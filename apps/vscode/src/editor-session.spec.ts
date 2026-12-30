import { type HostMessage, PROTOCOL_VERSION } from '@gravionlabs/cartouche-editor-protocol';
import { EditorSession, type SessionDocument } from './editor-session';
import { LinkedPathError } from './linked-path';

const v = PROTOCOL_VERSION;

/** A document as VS Code keeps it, with CRLF if asked for. */
function fake(text = 'one', eol = '\n') {
  const posted: HostMessage[] = [];
  const openLinked = vi.fn<(path: string) => Promise<void>>(async () => {});
  const state = { text, version: 1, writable: true, readOnly: false, undo: [] as string[] };
  let before: () => void = () => {};
  let after: () => void = () => {};
  const change = (next: string) => {
    state.text = next;
    state.version++;
    session.documentChanged();
  };
  const document: SessionDocument = {
    read: () => ({
      text: state.text,
      version: state.version,
      ...(state.readOnly && { readOnly: true as const }),
    }),
    replace: async (next) => {
      const { version } = state;
      before();
      if (!state.writable || state.version !== version) return false;
      state.undo.push(state.text);
      change(next.replace(/\r\n?|\n/g, eol));
      after();
      return true;
    },
  };
  const session = new EditorSession(document, {
    post: (message) => posted.push(message),
    confirm: async () => null,
    copy: async () => {
      throw new Error('no clipboard');
    },
    openLinked,
  });
  const edit = async (id: string, next: string, version: number) => {
    session.receive({ v, type: 'edit', id, text: next, version });
    await session.idle();
  };
  return {
    session,
    state,
    posted,
    openLinked,
    change,
    edit,
    beforeApply: (run: () => void) => (before = run),
    afterApply: (run: () => void) => (after = run),
  };
}

describe('EditorSession', () => {
  it('says that a document is read-only, in an answer and in a change', async () => {
    const { session, state, change, posted } = fake();
    state.readOnly = true;
    session.receive({ v, type: 'read', id: 'a' });
    await session.idle();
    change('two');

    expect(posted).toEqual([
      { v, type: 'document', id: 'a', text: 'one', version: 1, readOnly: true },
      { v, type: 'changed', text: 'two', version: 2, readOnly: true },
    ]);
  });

  it('applies no edit and no draft to a read-only document, and reports no error', async () => {
    const { session, state, posted, edit } = fake();
    state.readOnly = true;
    await edit('a', 'two', 1);
    await edit('b', 'two', 7);
    session.receive({ v, type: 'draft', text: 'typed', version: 1 });

    expect(await session.close()).toBe(false);
    expect(state.undo).toEqual([]);
    expect(posted.map((message) => message.type)).toEqual(['document', 'document']);
  });

  it('applies the draft once the webview is gone', async () => {
    const { session, state } = fake();
    session.receive({ v, type: 'draft', text: 'typed', version: 1 });

    expect(await session.close()).toBe(true);
    expect(state.text).toBe('typed');
  });

  it('applies a draft made while its own edit was on the way', async () => {
    const { session, state } = fake();
    session.receive({ v, type: 'edit', id: 'a', text: 'two', version: 1 });
    session.receive({ v, type: 'draft', text: 'typed', version: 1 });

    expect(await session.close()).toBe(true);
    expect(state.text).toBe('typed');
  });

  it('applies such a draft to a document with CRLF', async () => {
    const { session, state } = fake('a\r\nb', '\r\n');
    session.receive({ v, type: 'edit', id: 'a', text: 'a\nc', version: 1 });
    session.receive({ v, type: 'draft', text: 'a\ntyped', version: 1 });

    expect(await session.close()).toBe(true);
    expect(state.text).toBe('a\r\ntyped');
  });

  it('keeps a change of others that lands before its own edit is reported as applied', async () => {
    const { session, state, change, afterApply } = fake();
    afterApply(() => change('theirs'));
    session.receive({ v, type: 'edit', id: 'a', text: 'two', version: 1 });
    session.receive({ v, type: 'draft', text: 'typed', version: 1 });

    expect(await session.close()).toBe(false);
    expect(state.text).toBe('theirs');
  });

  it('drops a draft that was taken back, replaced by an edit, or is out of date', async () => {
    const taken = fake();
    taken.session.receive({ v, type: 'draft', text: 'typed', version: 1 });
    taken.session.receive({ v, type: 'draft', text: null, version: 1 });
    expect(await taken.session.close()).toBe(false);

    const edited = fake();
    edited.session.receive({ v, type: 'draft', text: 'typed', version: 1 });
    edited.session.receive({ v, type: 'edit', id: 'a', text: 'two', version: 1 });
    expect(await edited.session.close()).toBe(false);
    expect(edited.state.text).toBe('two');

    const old = fake();
    old.session.receive({ v, type: 'draft', text: 'typed', version: 1 });
    old.change('theirs');
    expect(await old.session.close()).toBe(false);
    expect(old.state.text).toBe('theirs');
  });

  it('applies an edit on its version, in one undo step, and does not echo it', async () => {
    const { edit, state, posted } = fake();
    await edit('a', 'two', 1);

    expect(state.text).toBe('two');
    expect(state.undo).toEqual(['one']);
    expect(posted).toEqual([{ v, type: 'document', id: 'a', text: 'two', version: 2 }]);
  });

  it('never applies an edit made on an older version', async () => {
    const { edit, change, state, posted } = fake();
    change('theirs');
    posted.length = 0;

    await edit('a', 'mine', 1);

    expect(state.text).toBe('theirs');
    expect(posted).toMatchObject([{ type: 'failed', id: 'a', code: 'changed-on-disk' }]);
  });

  it('changes nothing when an edit arrives twice', async () => {
    const { session, state, change } = fake();
    const message = { v, type: 'edit', id: 'a', text: 'mine', version: 1 };
    session.receive(message);
    await session.idle();
    change('newer');
    session.receive(message);
    await session.idle();

    expect(state.text).toBe('newer');
  });

  it('reports a change that came while the edit was on its way', async () => {
    const { edit, change, beforeApply, state, posted } = fake();
    beforeApply(() => change('theirs'));

    await edit('a', 'mine', 1);

    expect(state.text).toBe('theirs');
    expect(posted).toMatchObject([
      { type: 'changed', text: 'theirs', version: 2 },
      { type: 'failed', code: 'changed-on-disk' },
    ]);
  });

  it('answers an edit that VS Code does not apply', async () => {
    const { edit, state, posted } = fake();
    state.writable = false;

    await edit('a', 'mine', 1);

    expect(posted).toMatchObject([{ type: 'failed', code: 'denied' }]);
  });

  it('leaves a document with CRLF as it is when the edit says the same', async () => {
    const { edit, state, posted } = fake('a\r\nb\r\n', '\r\n');

    await edit('a', 'a\nb\n', 1);
    expect(state.undo).toEqual([]);

    await edit('b', 'a\nc\n', 1);
    expect(state.text).toBe('a\r\nc\r\n');
    expect(posted.map((message) => message.type)).toEqual(['document', 'document']);
  });

  it('answers a read after the edits before it', async () => {
    const { session, posted } = fake();
    session.receive({ v, type: 'edit', id: 'a', text: 'two', version: 1 });
    session.receive({ v, type: 'read', id: 'b' });
    await session.idle();

    expect(posted[1]).toEqual({ v, type: 'document', id: 'b', text: 'two', version: 2 });
  });

  it('reports the changes of others', () => {
    const { change, posted } = fake();
    change('theirs');

    expect(posted).toEqual([{ v, type: 'changed', text: 'theirs', version: 2 }]);
  });

  it('opens the diagram of a reference, by the path as it is written', async () => {
    const { session, posted, openLinked } = fake();
    session.receive({ v, type: 'open-linked', id: 'a', path: './sub/b.uml.yaml' });
    await vi.waitFor(() => expect(posted).toHaveLength(1));

    expect(openLinked.mock.calls).toEqual([['./sub/b.uml.yaml']]);
    expect(posted).toEqual([{ v, type: 'opened', id: 'a' }]);
  });

  it.each([
    [new LinkedPathError('denied', 'Refused.'), 'denied', 'Refused.'],
    [new LinkedPathError('not-found', 'Gone.'), 'not-found', 'Gone.'],
    [new Error('No connection.'), 'other', 'No connection.'],
  ])('answers when the diagram of a reference does not open: %s', async (error, code, message) => {
    const { session, posted, openLinked } = fake();
    openLinked.mockRejectedValue(error);
    session.receive({ v, type: 'open-linked', id: 'a', path: 'b.uml.yaml' });
    await vi.waitFor(() => expect(posted).toHaveLength(1));

    expect(posted).toEqual([{ v, type: 'failed', id: 'a', code, message }]);
  });

  it('opens nothing for a message with a wrong shape', async () => {
    const { session, posted, openLinked } = fake();
    session.receive({ v, type: 'open-linked', id: 'a' });
    session.receive({ v, type: 'open-linked', id: 'a', path: 1 });
    session.receive({ v, type: 'open-linked', path: 'b.uml.yaml' });
    session.receive({ v, type: 'read', id: 'b' });
    await session.idle();

    expect(openLinked).not.toHaveBeenCalled();
    expect(posted.map((message) => message.type)).toEqual(['document']);
  });

  it('ignores what is not part of the protocol, and answers a failure', async () => {
    const { session, posted } = fake();
    session.receive({ type: 'edit', text: 'x' });
    session.receive({ v, type: 'copy', id: 'a', text: 'x' });
    await vi.waitFor(() => expect(posted).toHaveLength(1));

    expect(posted).toEqual([
      { v, type: 'failed', id: 'a', code: 'other', message: 'no clipboard' },
    ]);
  });
});
