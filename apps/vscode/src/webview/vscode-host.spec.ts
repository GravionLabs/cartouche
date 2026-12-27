import { describeHostContract } from '@gravionlabs/cartouche-editor/testing';
import { type HostMessage, PROTOCOL_VERSION } from '@gravionlabs/cartouche-editor-protocol';
import { EditorSession } from '../editor-session';
import { VsCodeHost } from './vscode-host';

const v = PROTOCOL_VERSION;

/**
 * The host connected to the session of the extension, with a document and a window of VS Code in
 * memory. Messages arrive later and as copies, as between the two processes.
 */
function connected() {
  const window = new EventTarget();
  const post = (message: unknown) => {
    const data = structuredClone(message);
    queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', { data })));
  };
  const state = {
    text: 'first',
    version: 1,
    readOnly: false,
    answer: null as string | null,
    clipboard: '',
  };
  const session = new EditorSession(
    {
      read: () => ({
        text: state.text,
        version: state.version,
        ...(state.readOnly && { readOnly: true as const }),
      }),
      replace: async (text) => {
        change(text);
        return true;
      },
    },
    {
      post: (message: HostMessage) => post(message),
      confirm: async () => {
        const { answer } = state;
        state.answer = null;
        return answer;
      },
      copy: async (text) => void (state.clipboard = text),
    },
  );
  const change = (text: string) => {
    state.text = text;
    state.version++;
    session.documentChanged();
  };
  const host = new VsCodeHost(
    {
      postMessage: (message) => {
        const data = structuredClone(message);
        queueMicrotask(() => session.receive(data));
      },
    },
    window as Window,
  );
  return { host, state, change, post };
}

/** What a host without files is never asked. */
const unused = () => {
  throw new Error('VS Code has no files of its own here');
};

describeHostContract('VsCodeHost', ['document-session'], () => {
  const { host, state, change } = connected();
  return {
    host,
    writeFile: unused,
    readFile: unused,
    pickNext: unused,
    cancelNextDialog: () => void (state.answer = null),
    answerNext: (id) => void (state.answer = id),
    failNextWrite: unused,
    requestOpen: unused,
    changeDocument: change,
  };
});

describe('VsCodeHost', () => {
  it('copies text to the clipboard of VS Code', async () => {
    const { host, state } = connected();

    await host.copy({ text: 'x' });

    expect(state.clipboard).toBe('x');
  });

  it('ignores answers nobody waits for and messages that are not of the protocol', async () => {
    const { host, post } = connected();
    const changed = vi.fn<() => void>();
    host.session.onChange(changed);

    post({ v, type: 'document', id: 'gone', text: 'x', version: 9 });
    post({ v: 2, type: 'changed', text: 'x', version: 9 });
    post('nonsense');

    await expect(host.session.read()).resolves.toEqual({ text: 'first', version: 1 });
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('VsCodeHost with a read-only document', () => {
  it('says so when it reads it and when it changes', async () => {
    const { host, state, change } = connected();
    state.readOnly = true;
    const changed = vi.fn<(document: unknown) => void>();
    host.session.onChange(changed);

    await expect(host.session.read()).resolves.toEqual({
      text: 'first',
      version: 1,
      readOnly: true,
    });
    change('second');
    await vi.waitFor(() =>
      expect(changed).toHaveBeenCalledWith({ text: 'second', version: 2, readOnly: true }),
    );
  });
});
