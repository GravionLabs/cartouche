import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { parseSequenceDiagram, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentRegistry, type OpenDocument } from '../../documents/document-registry';
import { Selection } from '../../documents/view-state';
import { HOST } from '../../host/host-token';
import { MemoryHost } from '../../host/memory-host';
import { Shell } from '../../shell/shell';
import { messagesIn } from './edits';
import { sequenceEditor } from './index';
import { SAMPLE } from './testing';
import { WalkthroughStore } from './walkthrough-store';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('copy and paste in sequence diagrams', () => {
  let fixture: ComponentFixture<Shell>;
  let element: HTMLElement;
  let open: OpenDocument;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: HOST, useValue: new MemoryHost() }] });
    open = await TestBed.inject(DocumentRegistry).open(sequenceEditor, {
      model: parseSequenceDiagram(SAMPLE),
      name: 'Sample',
    });
    fixture = TestBed.createComponent(Shell);
    element = fixture.nativeElement;
    // Events of the document reach the listeners only while the editor is part of it.
    document.body.append(element);
    await settle();
  });

  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const model = () => open.store.model() as SequenceDiagram;
  const selection = () => open.injector.get(Selection);
  const select = async (...ids: string[]) => {
    selection().set(ids);
    await settle();
  };
  const messages = () => messagesIn(model().messages).map(({ id }) => id);
  const announced = () =>
    element.querySelector('cx-sequence-canvas .announcement')!.textContent!.trim();

  /** As the browser sends it; `text` is what the clipboard holds. */
  async function clipboard(type: 'copy' | 'cut' | 'paste', text = '') {
    let data = text;
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => data, setData: (_: string, value: string) => (data = value) },
    });
    document.body.dispatchEvent(event);
    await settle();
    return { text: data, handled: event.defaultPrevented };
  }
  async function modD(): Promise<boolean> {
    const event = new KeyboardEvent('keydown', {
      key: 'd',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    await settle();
    return event.defaultPrevented;
  }

  it('takes the note on a message, and keeps the one of a participant that stays', async () => {
    const from = messagesIn(model().messages).find(({ id }) => id === 'first')!;
    const participant = 'from' in from ? from.from : '';
    open.store.apply((before) => ({
      ...(before as SequenceDiagram),
      annotations: [
        { id: 'n', type: 'note', text: 'Why', to: 'first' },
        { id: 'm', type: 'note', text: 'Who', to: participant },
      ],
    }));
    const before = model();
    await select('first');
    const { text } = await clipboard('cut');

    // Another diagram may need the participant, and then gets its note too.
    expect(announced()).toBe('Cut 1 message and 2 notes');
    expect(model().annotations!.map(({ id }) => id)).toEqual(['m']);

    await clipboard('paste', text);
    expect(announced()).toBe('Pasted 1 message and 1 note');
    expect(model().annotations).toMatchObject([{ id: 'm' }, { text: 'Why', to: 'message-1' }]);
    open.store.undo();
    open.store.undo();
    expect(model()).toBe(before);
  });

  it('pastes new messages behind the selected one, selected, in one undo step', async () => {
    await select('first');
    const { text, handled } = await clipboard('copy');
    expect(handled).toBe(true);
    expect(announced()).toBe('Copied 1 message');

    const before = model();
    await select('second');
    await clipboard('paste', text);

    expect(messages()).toEqual(['first', 'second', 'message-1', 'inside', 'other', 'last']);
    expect(selection().ids()).toEqual(['message-1']);
    expect(announced()).toBe('Pasted 1 message');
    open.store.undo();
    expect(model()).toBe(before);
    expect(open.store.canUndo()).toBe(false);
  });

  it('cuts messages and pastes them again at the end', async () => {
    await select('first', 'second');
    const { text } = await clipboard('cut');

    expect(messages()).toEqual(['inside', 'other', 'last']);
    expect(selection().ids()).toEqual([]);
    await clipboard('paste', text);
    expect(messages()).toHaveLength(5);
  });

  it('duplicates a participant with Mod+D, without its messages', async () => {
    await select('a');

    expect(await modD()).toBe(true);
    expect(model().participants.map((p) => p.name)).toEqual(['Alice', 'Bob', 'Carl', 'Alice']);
    expect(messages()).toHaveLength(5);
    expect(selection().ids()).toEqual(['participant-1']);
  });

  it('pastes into another diagram, adding the participants that are missing', async () => {
    await select('first');
    const { text } = await clipboard('copy');
    await clipboard(
      'paste',
      text
        .replace('id: a', 'id: z')
        .replace('name: Alice', 'name: Zoe')
        .replace('from: a', 'from: z'),
    );

    expect(model().participants.map((p) => p.name)).toEqual(['Alice', 'Bob', 'Carl', 'Zoe']);
  });

  it('says why a diagram of another kind is not pasted', async () => {
    await clipboard('paste', 'kind: class-diagram\nversion: 1\nname: x');

    expect(open.store.notice()).toContain('Nothing was pasted.');
    expect(open.store.canUndo()).toBe(false);
  });

  it('neither cuts nor pastes during a walkthrough, and keeps its keys', async () => {
    await select('first');
    const { text } = await clipboard('copy');
    const walkthrough = open.injector.get(WalkthroughStore);
    walkthrough.start();
    await settle();
    const before = model();
    const position = walkthrough.position();
    await select('first');

    await clipboard('paste', text);
    await clipboard('cut');
    await modD();

    expect(model()).toBe(before);
    expect(walkthrough.position()).toBe(position);
  });
});
