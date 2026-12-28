import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FCanvasComponent } from '@foblex/flow';
import { DiagramFormatError, readYaml, writeYaml } from '@gravionlabs/cartouche-format';
import { ClassCanvas } from '../kinds/class/class-canvas';
import { classDiagramEditor } from '../kinds/class/class-diagram-editor';
import { sequenceEditor } from '../kinds/sequence';
import { SequenceCanvas } from '../kinds/sequence/sequence-canvas';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { SESSION_PAUSE } from '../documents/session-sync';
import { SETTINGS_TAB } from '../documents/settings-tab';
import { addBox, BoxCanvas, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import {
  type DocumentSession,
  type HostAbility,
  HostError,
  type SessionDocument,
} from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Selection } from '../documents/view-state';
import { CODE_EDITOR_FACTORY, type CodeEditorOptions } from '../source/code-editor';
import { SOURCE_DEBOUNCE_MS } from '../source/source-sync';
import { SVG_TO_PNG } from './png';
import { SessionEditor } from './session-editor';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

/** The boxes as YAML, as the reader of the files takes YAML alone. */
const yamlBoxes: typeof boxEditor = {
  ...boxEditor,
  load: async () => ({
    ...(await boxEditor.load()),
    kind: {
      ...boxKind,
      parse: (text) => {
        const { title, boxes } = readYaml(text) as Boxes;
        if (!title) throw new DiagramFormatError('The title is missing.', ['title']);
        return { model: { title, boxes }, notes: [] };
      },
      serialize: ({ title, boxes }) => writeYaml({ kind: 'boxes', title, boxes }),
    },
  }),
};

/** The text of a box diagram. */
const text = (title: string, ...boxes: string[]) => writeYaml({ kind: 'boxes', title, boxes });

/**
 * The session of a `MemoryHost`, watched: it records the edits, can hold back their answers and can
 * deliver a change again, as a slow line between editor and host would.
 */
function watched(host: MemoryHost, readOnly = false) {
  const inner = host.session!;
  const edits: { text: string; version: number }[] = [];
  const listeners = new Set<(document: SessionDocument) => void>();
  let gate: Promise<void> | undefined;
  let release = () => {};
  /** As a host says it of a document that cannot be written. */
  const marked = (document: SessionDocument) => (readOnly ? { ...document, readOnly } : document);
  const session: DocumentSession = {
    read: async () => marked(await inner.read()),
    onChange: (changed) => {
      listeners.add(changed);
      const stop = inner.onChange((document) => changed(marked(document)));
      return () => {
        listeners.delete(changed);
        stop();
      };
    },
    edit: async (text, version) => {
      edits.push({ text, version });
      await gate;
      return inner.edit(text, version);
    },
  };
  Object.defineProperty(host, 'session', { value: session });
  return {
    session,
    edits,
    deliver: (document: SessionDocument) => listeners.forEach((changed) => changed(document)),
    holdEdits: () => void (gate = new Promise<void>((resolve) => (release = resolve))),
    releaseEdits: () => release(),
    read: () => inner.read(),
  };
}

describe('SessionEditor', () => {
  let fixture: ComponentFixture<SessionEditor>;
  let element: HTMLElement;
  let host: MemoryHost;
  let session: ReturnType<typeof watched>;
  let typing: CodeEditorOptions | undefined;
  let shownText: string;

  // Whether the source panel is open is remembered.
  beforeEach(() => localStorage.clear());

  const settle = async (ms = 50) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const sent = () => settle(SESSION_PAUSE + 100);

  async function start(
    document: string,
    readOnly = false,
    abilities: HostAbility[] = ['document-session'],
  ) {
    host = new MemoryHost({ abilities, document });
    session = watched(host, readOnly);
    typing = undefined;
    const codeEditor = async (_: HTMLElement, options: CodeEditorOptions) => {
      typing = options;
      shownText = options.text;
      const ignore = () => {};
      return {
        setText: (text: string) => void (shownText = text),
        showError: ignore,
        mark: ignore,
        scrollTo: ignore,
        reveal: ignore,
        destroy: ignore,
      };
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: HOST, useValue: host },
        { provide: CODE_EDITOR_FACTORY, useValue: codeEditor },
        // jsdom draws no pictures.
        { provide: SVG_TO_PNG, useValue: async () => ({ content: new Uint8Array([137]) }) },
        provideEditorKinds(yamlBoxes, classDiagramEditor, sequenceEditor),
      ],
    });
    fixture = TestBed.createComponent(SessionEditor);
    element = fixture.nativeElement;
    await vi.waitFor(async () => {
      await settle();
      expect(element.querySelector('cx-editor-toolbar, .unreadable')).not.toBeNull();
    });
  }

  const canvas = () => fixture.debugElement.query(By.directive(BoxCanvas)).injector.get(BoxCanvas);
  const store = () => canvas().store as DocumentStore<Boxes>;
  const add = (id: string) => store().apply(addBox(id));
  const boxes = () => store().model().boxes;
  const messages = () => element.querySelector('.messages')?.textContent ?? '';
  const openSource = async () => {
    element.querySelector<HTMLButtonElement>('.source-toggle')!.click();
    await vi.waitFor(async () => {
      await settle();
      expect(typing).toBeDefined();
    });
  };
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    return event;
  };

  it('offers Walkthrough for a sequence diagram, and Source, above the editor', async () => {
    await start(
      [
        'kind: sequence-diagram',
        'version: 1',
        'name: Hello',
        'participants:',
        '  - { id: a, name: Alice, kind: actor }',
        'messages:',
        '  - { id: m, from: a, to: a, text: hello, kind: sync }',
        '',
      ].join('\n'),
    );
    const names = () =>
      [...element.querySelectorAll('.bar button')].map((button) => button.textContent?.trim());
    const walkthrough = () =>
      element.querySelector<HTMLButtonElement>('[data-action=walkthrough]')!;

    expect(names()).toEqual(['Walkthrough', 'Source']);
    walkthrough().click();
    await settle();
    expect(walkthrough().getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('cx-walkthrough-panel')).not.toBeNull();
    walkthrough().click();
    await settle();
    expect(element.querySelector('cx-walkthrough-panel')).toBeNull();
  });

  it('leaves the keys of the command palette to the host, and does not list them', async () => {
    await start(text('T', 'a'));

    expect(press('k', { ctrlKey: true }).defaultPrevented).toBe(false);
    const dialog = element.querySelector('cx-shortcuts-dialog')!;
    expect(dialog.textContent).toContain('Keyboard shortcuts');
    expect(dialog.textContent).not.toContain('ommand palette');
    expect(dialog.querySelector('.note')!.textContent!.replaceAll(/\s+/g, ' ').trim()).toBe(
      'A field you type in keeps its own keys; only Open, Save and Save as work there too.',
    );
  });

  it('has no settings, also in a program that provides them', async () => {
    TestBed.overrideProvider(SETTINGS_TAB, {
      useValue: { label: 'Settings', load: async () => SessionEditor },
    });
    await start(text('T', 'a'));

    expect(press(',', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(element.querySelector('cx-shortcuts-dialog')!.textContent).not.toContain('Settings');
  });

  it('shows the document of the host with canvas, inspector, toolbar, problems and source', async () => {
    await start(text('Draft', 'a', 'bad'));
    await openSource();

    expect(element.querySelector('cx-box-canvas')).not.toBeNull();
    expect(element.querySelector('cx-box-inspector')).not.toBeNull();
    expect(element.querySelector('[data-action=problems]')?.getAttribute('aria-label')).toContain(
      '1 error, 1 hint',
    );
    expect(shownText).toBe(text('Draft', 'a', 'bad'));
    expect(element.querySelector('cx-document-tabs, cx-draft-banner, [data-file]')).toBeNull();
    expect(session.edits).toEqual([]);
  });

  it.each([
    [
      'class',
      'kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: a\n    name: A\n',
      'cx-class-canvas',
    ],
    [
      'sequence',
      'kind: sequence-diagram\nversion: 1\nname: S\nparticipants:\n  - id: a\n    name: A\n    kind: actor\n',
      'cx-sequence-canvas',
    ],
  ])('shows a %s diagram', async (_, text, selector) => {
    await start(text);

    expect(element.querySelector('.unreadable')?.textContent ?? '').toBe('');
    expect(element.querySelector(selector)).not.toBeNull();
    await sent();
    expect(session.edits).toEqual([]);
  });

  it('sends quick changes as one edit, on the version they were made on', async () => {
    await start(text('T', 'a'));

    add('b');
    await settle();
    add('c');
    await sent();

    expect(session.edits).toEqual([{ text: text('T', 'a', 'b', 'c'), version: 1 }]);
    add('d');
    await sent();
    expect(session.edits[1]).toEqual({ text: text('T', 'a', 'b', 'c', 'd'), version: 2 });
  });

  it('sends a waiting change at once when the window loses the focus', async () => {
    await start(text('T', 'a'));

    add('b');
    await settle(0);
    window.dispatchEvent(new Event('blur'));

    expect(session.edits).toEqual([{ text: text('T', 'a', 'b'), version: 1 }]);
  });

  it.each([
    [
      'label of a fragment',
      [
        'kind: sequence-diagram',
        'version: 1',
        'name: S',
        'participants:',
        '  - { id: a, name: A, kind: actor }',
        'messages:',
        '  - fragment: loop',
        '    label: "first\\nsecond"',
        '    messages: [{ id: m1, from: a, to: a, kind: sync }]',
        '',
      ].join('\n'),
      '@messages[0]',
      'cx-sequence-inspector input',
    ],
    [
      'description of a diagram',
      'kind: class-diagram\nversion: 1\nname: C\ndescription: |\n  one\n  two\nclasses:\n  - id: a\n    name: A\n',
      undefined,
      'cx-diagram-details textarea',
    ],
  ])(
    'leaves an untouched %s with line breaks as it is when the window loses the focus',
    async (_, document, selected, selector) => {
      await start(document);
      if (selected) {
        fixture.debugElement
          .query(By.directive(SequenceCanvas))
          .injector.get(Selection)
          .set([selected]);
      } else {
        element.querySelector<HTMLButtonElement>('cx-diagram-details .toggle')!.click();
      }
      await settle();
      const field = element.querySelector<HTMLInputElement>(selector)!;
      expect(field.value).toContain(selected ? 'first' : 'one\ntwo');
      field.focus();

      window.dispatchEvent(new Event('blur'));
      await sent();

      expect(session.edits).toEqual([]);
    },
  );

  it('sends typed text that is not committed when the window loses the focus', async () => {
    await start('kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: a\n    name: A\n');
    const name = element.querySelector<HTMLInputElement>('cx-diagram-details input')!;
    name.focus();
    name.value = 'New';
    name.dispatchEvent(new Event('input', { bubbles: true }));

    window.dispatchEvent(new Event('blur'));

    expect(session.edits).toEqual([{ text: expect.stringContaining('name: New\n'), version: 1 }]);
  });

  it('tells the host of a typed name that is not committed, and takes it back', async () => {
    const original = 'kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: a\n    name: A\n';
    await start(original);
    const drafts: (string | null)[] = [];
    session.session.draft = (draft) => void drafts.push(draft);
    const name = element.querySelector<HTMLInputElement>('cx-diagram-details input')!;
    const typeName = (value: string) => {
      name.value = value;
      name.dispatchEvent(new Event('input', { bubbles: true }));
    };

    typeName('New');
    await settle(0);
    expect(drafts).toEqual([expect.stringContaining('name: New\n')]);
    // Nothing was done to the document: no edit, and the field is as typed.
    await sent();
    expect(session.edits).toEqual([]);
    expect(name.value).toBe('New');

    typeName('C');
    await settle(0);
    expect(drafts).toEqual([expect.stringContaining('name: New\n'), null]);
  });

  describe('with text typed on the canvas of a sequence diagram', () => {
    const original = [
      'kind: sequence-diagram',
      'version: 1',
      'name: S',
      'participants:',
      '  - { id: a, name: A, kind: actor }',
      'messages:',
      '  - { id: m1, from: a, to: a, kind: sync, text: Ask }',
      '  - { fragment: loop, label: again, messages: [{ id: m2, from: a, to: a, kind: sync }] }',
      'notes:',
      '  - { on: a, text: Aside }',
      '',
    ].join('\n');
    let drafts: (string | null)[];

    const typeIn = async (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };
    const renameField = () => element.querySelector<HTMLTextAreaElement>('textarea.rename');

    beforeEach(async () => {
      await start(original);
      drafts = [];
      session.session.draft = (draft) => void drafts.push(draft);
    });

    it.each([
      ['a participant', 'a'],
      ['a message', 'm1'],
      ['a fragment', '@messages[1]'],
      ['a note', '@notes[0]'],
    ])('keeps the field of %s open and tells the host of the text', async (_, id) => {
      const sequence = fixture.debugElement.query(By.directive(SequenceCanvas));
      sequence.injector.get(Selection).set([id]);
      await settle();
      press('F2');
      await settle();
      const field = renameField()!;

      await typeIn(field, 'N');
      await typeIn(field, 'New');

      expect(renameField() === field).toBe(true);
      expect(field.value).toBe('New');
      expect(drafts).toEqual([expect.stringMatching(/: N\b/), expect.stringMatching(/: New\b/)]);
      expect(session.edits).toEqual([]);

      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await sent();
      expect(renameField()).toBeNull();
      expect(session.edits).toEqual([{ text: drafts[1], version: 1 }]);
    });

    it('keeps the form of a new message open', async () => {
      element.querySelector<HTMLButtonElement>('.plus')!.click();
      await settle();
      const form = element.querySelector('.new-message')!;
      const name = element.querySelector<HTMLInputElement>('cx-diagram-details input')!;

      await typeIn(form.querySelector('input')!, 'Hello');
      await typeIn(name, 'Other');

      expect(drafts).toEqual([expect.stringContaining('name: Other\n')]);
      expect(element.querySelector('.new-message') === form).toBe(true);
      expect(form.querySelector('input')!.value).toBe('Hello');
    });
  });

  it('tells the host of a change before it is sent', async () => {
    await start(text('T', 'a'));
    const drafts: (string | null)[] = [];
    session.session.draft = (draft) => void drafts.push(draft);

    add('b');
    await settle(0);

    expect(drafts).toEqual([text('T', 'a', 'b')]);
    expect(session.edits).toEqual([]);
  });

  describe('with a text in the source panel that is not valid', () => {
    const invalid = `${text('TProbe', 'a')}  - [\n`;
    let drafts: { text: string | null; version: number }[];

    const typeSource = async (source: string) => {
      typing!.onChange(source);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(SOURCE_DEBOUNCE_MS + 100);
    };

    beforeEach(async () => {
      await start(text('T', 'a'));
      drafts = [];
      session.session.draft = (draft, version) => void drafts.push({ text: draft, version });
      await openSource();
      await typeSource(invalid);
    });

    it('tells the host of the text itself, and takes it back once it is as before', async () => {
      window.dispatchEvent(new Event('blur'));
      await sent();
      expect(drafts).toEqual([{ text: invalid, version: 1 }]);
      expect(session.edits).toEqual([]);
      expect(boxes()).toEqual(['a']);

      await typeSource(text('T', 'a'));
      element.dispatchEvent(new Event('focusout'));
      await settle();
      expect(drafts.at(-1)).toEqual({ text: null, version: 1 });
    });

    it('still tells it when the panel is closed, until the diagram is changed', async () => {
      element.querySelector<HTMLButtonElement>('.source-toggle')!.click();
      await settle();
      element.dispatchEvent(new Event('keyup'));
      await settle();
      expect(element.querySelector('cx-source-panel')).toBeNull();
      expect(drafts.at(-1)).toEqual({ text: invalid, version: 1 });

      add('b');
      await settle(0);
      expect(drafts.at(-1)).toEqual({ text: text('T', 'a', 'b'), version: 1 });
    });

    it('tells of a change of the diagram, which replaces the text', async () => {
      add('b');
      await settle(0);

      expect(drafts.at(-1)).toEqual({ text: text('T', 'a', 'b'), version: 1 });
      expect(drafts).toHaveLength(2);
    });

    it('says that it is dropped for a newer text of the host, also with the panel closed', async () => {
      element.querySelector<HTMLButtonElement>('.source-toggle')!.click();
      await settle();

      host.changeDocument(text('T', 'theirs'));
      await settle();

      expect(messages()).toContain('was not applied');
      expect(drafts.at(-1)?.text).toBeNull();
    });
  });

  it('tells the host again of typed text when an edit without it is sent', async () => {
    await start(text('T', 'a'));
    const calls: string[] = [];
    const edit = session.session.edit.bind(session.session);
    session.session.edit = (...edited) => {
      calls.push('edit');
      return edit(...edited);
    };
    session.session.draft = (draft) => void calls.push(`draft ${draft}`);
    await openSource();
    session.holdEdits();
    add('b');
    await settle(0);
    const invalid = `${text('T', 'a', 'b')}  - [\n`;
    typing!.onChange(invalid);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    await sent();

    expect(calls.slice(-2)).toEqual(['edit', `draft ${invalid}`]);
    session.releaseEdits();
    await sent();
  });

  it('sends no edit for a change that was taken back before it was sent', async () => {
    await start(text('T', 'a'));

    add('b');
    store().undo();
    await sent();

    expect(session.edits).toEqual([]);
  });

  it('sends what is typed in the source panel after the typing pauses', async () => {
    await start(text('T', 'a'));
    await openSource();

    typing!.onChange(text('T', 'a', 'b'));
    await settle(20);
    typing!.onChange(text('T', 'a', 'bc'));
    await settle(SOURCE_DEBOUNCE_MS + SESSION_PAUSE + 100);

    expect(session.edits).toEqual([{ text: text('T', 'a', 'bc'), version: 1 }]);
  });

  it('waits for an edit before it sends the next one', async () => {
    await start(text('T', 'a'));
    session.holdEdits();
    add('b');
    await sent();
    add('c');
    await sent();
    expect(session.edits).toHaveLength(1);

    session.releaseEdits();
    await sent();

    expect(session.edits).toEqual([
      { text: text('T', 'a', 'b'), version: 1 },
      { text: text('T', 'a', 'b', 'c'), version: 2 },
    ]);
    expect(messages()).toBe('');
  });

  it('takes a change of the host and keeps selection, zoom and position', async () => {
    await start(text('T', 'a', 'b'));
    const flow = () =>
      fixture.debugElement.query(By.directive(FCanvasComponent)).injector.get(FCanvasComponent);
    const before = flow();
    before.transform.position = { x: 120, y: 80 };
    before.transform.scale = 1.5;
    canvas().selection.set(['b']);
    await settle();

    host.changeDocument(text('T', 'z', 'b'));
    await settle();

    expect(boxes()).toEqual(['z', 'b']);
    expect(canvas().selection.ids()).toEqual(['b']);
    expect(flow()).toBe(before);
    expect(flow().transform.scale).toBe(1.5);
    expect(flow().transform.position).toEqual({ x: 120, y: 80 });

    host.changeDocument(text('T', 'z'));
    await settle();
    expect(canvas().selection.ids()).toEqual([]);
    await sent();
    expect(session.edits).toEqual([]);
    expect(messages()).toBe('');
  });

  it('keeps the selected fragment and note of a sequence diagram when they move', async () => {
    const sequence = (messages: string[], notes: string[]) =>
      [
        'kind: sequence-diagram',
        'version: 1',
        'name: S',
        'participants:',
        '  - { id: a, name: A, kind: actor }',
        'messages:',
        ...messages.map((message) => `  - ${message}`),
        'notes:',
        ...notes.map((note) => `  - { on: a, text: ${note} }`),
        '',
      ].join('\n');
    const first = '{ id: m1, from: a, to: a, kind: sync }';
    const loop = '{ fragment: loop, messages: [{ id: m2, from: a, to: a, kind: sync }] }';
    const added = '{ id: m3, from: a, to: a, kind: sync }';
    await start(sequence([first, loop], ['one', 'two']));
    const selection = fixture.debugElement
      .query(By.directive(SequenceCanvas))
      .injector.get(Selection);
    selection.set(['@messages[1]', '@notes[1]']);
    await settle();

    host.changeDocument(sequence([added, first, loop], ['zero', 'one', 'two']));
    await settle();

    expect(selection.ids()).toEqual(['@messages[2]', '@notes[2]']);

    selection.set(['@notes[2]']);
    host.changeDocument(sequence([added, first, loop], ['two', 'zero', 'one']));
    await settle();
    press('Delete');
    await sent();

    const written = (await session.read()).text;
    expect(written).not.toContain('two');
    expect(written).toContain('zero');
    expect(written).toContain('one');
  });

  it('ignores a change that arrives late or twice', async () => {
    await start(text('T', 'a'));
    host.changeDocument(text('T', 'b'));
    host.changeDocument(text('T', 'c'));
    await settle();

    session.deliver({ text: text('T', 'b'), version: 2 });
    session.deliver({ text: text('T', 'other'), version: 3 });
    await settle();

    expect(boxes()).toEqual(['c']);
  });

  it('ignores a change that is older than what an edit has made', async () => {
    await start(text('T', 'a'));
    add('b');
    await sent();

    session.deliver({ text: text('T', 'a'), version: 1 });
    await settle();

    expect(boxes()).toEqual(['a', 'b']);
  });

  it('drops a change not yet sent when the host has a newer text, and says so', async () => {
    await start(text('T', 'a'));
    add('mine');

    host.changeDocument(text('T', 'theirs'));
    await sent();

    expect(boxes()).toEqual(['theirs']);
    expect(session.edits).toEqual([]);
    expect(messages()).toContain('was not applied');
  });

  it('drops text typed in the source panel when the host has a newer one, and says so', async () => {
    await start(text('T', 'a'));
    await openSource();
    typing!.onChange(text('not yet read', 'mine'));

    host.changeDocument(text('T', 'theirs'));
    await settle(SOURCE_DEBOUNCE_MS + SESSION_PAUSE + 100);

    expect(boxes()).toEqual(['theirs']);
    expect(shownText).toBe(text('T', 'theirs'));
    expect(session.edits).toEqual([]);
    expect(messages()).toContain('was not applied');
  });

  it('takes over the newer text when an edit is refused, and never sends the old one again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await start(text('T', 'a'));
    session.holdEdits();
    add('mine');
    await sent();
    add('more');
    // The change of the host is on its way: only the refusal tells.
    const changed = vi.spyOn(session, 'deliver');
    host.changeDocument(text('T', 'theirs'));

    session.releaseEdits();
    await sent();
    await sent();

    expect(changed).not.toHaveBeenCalled();
    expect(boxes()).toEqual(['theirs']);
    expect(session.edits).toHaveLength(1);
    expect(await session.read()).toEqual({ text: text('T', 'theirs'), version: 2 });
    expect(messages()).toContain('was not applied');
  });

  it('keeps what was changed on a newer text while the refused edit was on its way', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await start(text('T', 'a'));
    session.holdEdits();
    add('mine');
    await sent();
    host.changeDocument(text('T', 'theirs'));
    await settle();
    add('after');

    session.releaseEdits();
    await sent();
    await sent();

    expect(await session.read()).toEqual({ text: text('T', 'theirs', 'after'), version: 3 });
    expect(boxes()).toEqual(['theirs', 'after']);
    expect(messages()).toContain('was not applied');
  });

  it('goes back to the text of the host when an edit fails for another reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await start(text('T', 'a'));
    host.failNextWrite('denied');

    add('mine');
    await sent();
    await sent();

    expect(boxes()).toEqual(['a']);
    expect(session.edits).toHaveLength(1);
    expect(messages()).toContain('was not applied: The write failed: denied.');
  });

  it('sends nothing when even the reading fails after a refused edit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await start(text('T', 'a'));
    host.failNextWrite('other');
    vi.spyOn(host.session!, 'read').mockRejectedValueOnce(new HostError('other'));

    add('mine');
    await sent();
    await sent();

    expect(boxes()).toEqual(['a']);
    expect(session.edits).toHaveLength(1);
    expect(messages()).toContain('was not applied');
  });

  const shownStyle = (selector: string) =>
    getComputedStyle(element.querySelector(selector)!).display;
  const CLASSES = 'kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: a\n    name: A\n';
  /** Selects the class, so that the inspector has something to show. */
  async function selectClass() {
    fixture.debugElement.query(By.directive(ClassCanvas)).injector.get(Selection).set(['a']);
    await settle();
    expect(element.querySelector('.inspector cx-inspector-frame')).not.toBeNull();
  }

  it('says that a picture was not copied when the clipboard refuses it', async () => {
    await start(CLASSES, false, ['document-session', 'clipboard-image']);
    vi.spyOn(host, 'copy').mockRejectedValue(new HostError('denied', 'Not allowed.'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    element
      .querySelector('f-flow')!
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    // The menu is a chunk of its own.
    const entry = () =>
      [...document.querySelectorAll<HTMLElement>('.hx-menu-item')].find(
        (item) => item.textContent!.trim() === 'Copy picture',
      );
    await vi.waitFor(() => expect(entry()).toBeDefined(), { timeout: 4000 });
    entry()!.click();
    await settle();

    expect(messages()).toContain('"class diagram.png" could not be copied: Not allowed.');
    element.querySelector<HTMLButtonElement>('.messages button')!.click();
    await settle();
    expect(messages()).toBe('');
  });

  it('shows a read-only document locked, in view mode and without the inspector', async () => {
    await start(text('T', 'a'), true);
    add('b');
    await sent();

    expect(boxes()).toEqual(['a']);
    expect(session.edits).toEqual([]);
    expect(store().locked()).toBe(true);
    const viewMode = element.querySelector<HTMLButtonElement>('[data-action=view-mode]')!;
    expect(viewMode.getAttribute('aria-pressed')).toBe('true');
    expect(viewMode.getAttribute('aria-disabled') ?? String(viewMode.disabled)).toBe('true');
    expect(element.querySelector('[role=alert]')).toBeNull();

    host.changeDocument(text('New', 'c'));
    await settle();
    expect(boxes()).toEqual(['c']);
    expect(store().locked()).toBe(true);
  });

  it('offers nothing to add in an empty read-only diagram', async () => {
    await start('kind: class-diagram\nversion: 1\nname: C\nclasses: []\n', true);

    expect(element.querySelector('[data-action=add-class]')).toBeNull();
    expect(shownStyle('.empty-diagram button')).toBe('none');
  });

  it('keeps the walkthrough of a read-only sequence diagram', async () => {
    await start(
      'kind: sequence-diagram\nversion: 1\nname: H\nparticipants:\n  - { id: a, name: A, kind: actor }\nmessages:\n  - { id: m, from: a, to: a, text: hi, kind: sync }\n',
      true,
    );

    element.querySelector<HTMLButtonElement>('[data-action=walkthrough]')!.click();
    await settle();

    expect(element.querySelector('cx-walkthrough-panel')).not.toBeNull();
    expect(shownStyle('.inspector')).not.toBe('none');
    expect(element.querySelector('[data-action=add-participant]')).toBeNull();
  });

  it('shows no inspector for what is selected in a read-only document', async () => {
    await start(CLASSES, true);
    await selectClass();

    expect(shownStyle('.inspector')).toBe('none');
  });

  it('leaves a document that can be written editable, with its inspector', async () => {
    await start(CLASSES);
    await selectClass();

    expect(shownStyle('.inspector')).not.toBe('none');
    const viewMode = element.querySelector<HTMLButtonElement>('[data-action=view-mode]')!;
    expect(viewMode.getAttribute('aria-pressed')).toBe('false');
    expect(element.querySelector('[data-action=add-class]')).not.toBeNull();
  });

  it('shows no undo and redo and leaves their keys and those of saving to the host', async () => {
    await start(text('T', 'a'));
    add('b');

    expect(element.querySelector('[data-action=undo], [data-action=redo]')).toBeNull();
    for (const [key, shiftKey] of [
      ['z', false],
      ['z', true],
      ['y', false],
      ['s', false],
      ['o', false],
    ] as const) {
      expect(press(key, { ctrlKey: true, shiftKey }).defaultPrevented).toBe(false);
    }
    expect(boxes()).toEqual(['a', 'b']);
    // What was just done is with the host before it acts on the key.
    expect(session.edits).toEqual([{ text: text('T', 'a', 'b'), version: 1 }]);
  });

  it('shows why the text cannot be read, and the diagram again once it is fixed', async () => {
    await start('kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: a\n    name: A\n');

    host.changeDocument('kind: class-diagram\nversion: 1\nname: C\nclasses: 7\n');
    await settle();

    expect(element.querySelector('cx-canvas, cx-editor-toolbar, .inspector')).toBeNull();
    expect(element.querySelector('.unreadable')?.textContent).toContain('Line 4:');

    host.changeDocument(
      'kind: class-diagram\nversion: 1\nname: C\nclasses:\n  - id: b\n    name: B\n',
    );
    await settle();

    expect(element.querySelector('.unreadable')).toBeNull();
    expect(element.querySelector('cx-class-canvas')?.textContent).toContain('B');
    await sent();
    expect(session.edits).toEqual([]);
  });

  it('starts with the findings for a text that cannot be read', async () => {
    await start('');

    expect(element.querySelector('.unreadable')?.textContent).toContain('Line 1:1');

    host.changeDocument(text('T', 'a'));
    await settle();
    expect(boxes()).toEqual(['a']);
  });

  const LINE = '# yaml-language-server: $schema=a.json';
  const lined = (title: string, ...boxes: string[]) => `${LINE}\n${text(title, ...boxes)}`;

  it('keeps the schema line of the document through an edit, and sends nothing on opening', async () => {
    await start(lined('T', 'a'));
    await sent();
    expect(session.edits).toEqual([]);

    add('b');
    await sent();

    expect(session.edits.map((edit) => edit.text)).toEqual([lined('T', 'a', 'b')]);
    expect(messages()).toBe('');
  });

  it('sends a schema line that is added, changed or removed in the source panel', async () => {
    await start(text('T', 'a'));
    await openSource();

    for (const typed of [lined('T', 'a'), `${LINE}2\n${text('T', 'a')}`, text('T', 'a')]) {
      typing!.onChange(typed);
      await settle(SOURCE_DEBOUNCE_MS + 100);
      await sent();

      expect(session.edits.at(-1)?.text).toBe(typed);
    }
    expect(session.edits).toHaveLength(3);
    expect(messages()).toBe('');
  });

  it('takes over a document that was changed outside only in the schema line', async () => {
    await start(text('T', 'a'));
    await openSource();

    host.changeDocument(lined('T', 'a'));
    await settle();

    expect(store().schemaLine()).toBe(LINE);
    expect(shownText).toBe(lined('T', 'a'));
    await sent();
    expect(session.edits).toEqual([]);
  });

  it('says so when a schema line not sent yet is overtaken by a change outside', async () => {
    await start(text('T', 'a'));
    await openSource();

    typing!.onChange(lined('T', 'a'));
    // Read, but the pause before the edit is sent is not over.
    typing!.onBlur();
    host.changeDocument(text('T', 'b'));
    await settle();

    expect(messages()).toContain('Your last change was not applied');
    expect(store().schemaLine()).toBeNull();
  });
});
