import { ApplicationRef } from '@angular/core';
import { DiagramFormatError, type Importer } from '@gravionlabs/cartouche-format';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { addBox, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { HOST_ABILITIES, type HostAbility, HostError } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from './document-files';
import { FileActions } from './file-actions';
import { Shell } from './shell';

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

// The box format has no field `kind`, so the test kind claims its files by being YAML of this form.
const kind = {
  ...boxKind,
  filePatterns: ['*.boxes'],
  parse: (text: string) => {
    const { title, boxes } = JSON.parse(text) as Boxes & { kind: string };
    if (!Array.isArray(boxes)) throw new Error('boxes must be a list');
    return { model: { title, boxes }, notes: [] as string[] };
  },
  serialize: ({ title, boxes }: Boxes) => JSON.stringify({ kind: 'boxes', title, boxes }),
};
const importer: Importer<Boxes> = {
  id: 'lines',
  label: 'Lines',
  filePatterns: ['*.mmd', '*.mermaid'],
  import: ([file]) => {
    if (file!.content === '!') {
      throw new DiagramFormatError('Unexpected text', [], {
        line: 2,
        column: 3,
        endLine: 2,
        endColumn: 4,
      });
    }
    return {
      model: { title: file!.name, boxes: file!.content.split('\n') },
      notes: ['Styles are left out.'],
    };
  },
};
const editor = {
  ...boxEditor,
  imports: [{ label: importer.label, patterns: importer.filePatterns }],
  load: async () => ({
    ...(await boxEditor.load()),
    kind: { ...kind, importers: [importer] },
  }),
};
const text = (...boxes: string[]) => kind.serialize({ title: 't', boxes });
const FILE = 'a.boxes';

describe('file actions of the shell', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<Shell>;
  let actions: ComponentFixture<FileActions>;
  let registry: DocumentRegistry;
  let files: DocumentFiles;

  const setUp = async (abilities?: readonly HostAbility[], kinds = [editor]) => {
    host = new MemoryHost({ abilities, files: { [FILE]: text('a') } });
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(...kinds)],
    });
    registry = TestBed.inject(DocumentRegistry);
    files = TestBed.inject(DocumentFiles);
    fixture = TestBed.createComponent(Shell);
    actions = TestBed.createComponent(FileActions);
    await settle();
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const button = (name: string) =>
    (actions.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-file=${name}]`);
  const alerts = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('[role=alert]')].map((alert) =>
      alert.textContent?.trim(),
    );
  const press = async (key: string, init: KeyboardEventInit = { ctrlKey: true }) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    await settle();
    return event;
  };
  const openFile = async () => {
    host.pickNext(FILE);
    await files.open();
    await settle();
    return registry.active()!;
  };
  const drop = async (name: string, content: string) => {
    host.writeFile(name, content);
    host.pickNext(name);
    await files.open();
    await settle();
  };
  const change = async () => {
    (registry.active()!.store as DocumentStore<Boxes>).apply(addBox('b'));
    await settle();
  };
  const store = () => registry.active()!.store;

  it('opens a file in a tab named after it, with the kind of its content', async () => {
    await setUp();
    expect(button('save')).toBeNull();

    button('open')!.click();
    host.pickNext(FILE);
    await settle();
    // The first click had nothing picked: cancelled.
    expect(registry.documents()).toEqual([]);

    await openFile();

    expect(store().name()).toBe(FILE);
    expect(store().kind.id).toBe('boxes');
    expect(store().dirty()).toBe(false);
    expect(button('save')?.textContent?.trim()).toBe('Save');
    expect(button('save-as')?.textContent?.trim()).toBe('Save as…');
    expect(button('save')?.querySelector('cx-icon svg')).not.toBeNull();
  });

  it('opens a file of another tool as a new unsaved document, and shows the notes', async () => {
    await setUp();

    await drop('shop.MMD', 'a\nb');

    expect(store().name()).toBe('shop');
    expect(store().model()).toEqual({ title: 'shop.MMD', boxes: ['a', 'b'] });
    expect(store().file()).toBeNull();
    expect(store().dirty()).toBe(true);
    expect(store().notice()).toBe('Styles are left out.');

    host.saveNextAs('shop.boxes');
    await files.save();

    expect(host.readFile('shop.MMD')).toBe('a\nb');
    expect(host.readFile('shop.boxes')).toBe(
      kind.serialize({ title: 'shop.MMD', boxes: ['a', 'b'] }),
    );
  });

  /** A kind whose importer shares the ending of its name with diagrams, as `*compose.yaml`. */
  const importingYaml = (accepts?: Importer<Boxes>['accepts']) => ({
    ...editor,
    imports: [{ label: 'Lines', patterns: ['*stack.yaml'] }],
    load: async () => ({
      ...(await boxEditor.load()),
      kind: { ...kind, importers: [{ ...importer, filePatterns: ['*stack.yaml'], accepts }] },
    }),
  });
  const notADiagram: Importer<Boxes>['accepts'] = ([file]) => !file!.content.startsWith('{"kind"');

  it('imports a file with the name of a diagram when an importer accepts it', async () => {
    await setUp(undefined, [importingYaml(notADiagram)]);

    await drop('my-stack.yaml', 'a');

    expect(store().name()).toBe('my-stack');
    expect(store().file()).toBeNull();
    expect(store().dirty()).toBe(true);
    host.saveNextAs('shop.boxes');
    await files.save();
    expect(host.readFile('my-stack.yaml')).toBe('a');
  });

  it.each([
    ['that no importer accepts', notADiagram],
    ['of an importer that cannot judge the content', undefined],
  ])('reads a file with the name of a diagram %s as a diagram', async (_, accepts) => {
    await setUp(undefined, [importingYaml(accepts)]);

    await drop('stack.yaml', text('a'));

    expect(store().name()).toBe('stack.yaml');
    expect(store().file()?.name).toBe('stack.yaml');
    expect(store().dirty()).toBe(false);
    await change();
    await files.save();
    expect(host.readFile('stack.yaml')).toBe(text('a', 'b'));
  });

  it('opens an import and a diagram of such names picked together, in their order', async () => {
    await setUp(undefined, [importingYaml(notADiagram)]);
    host.writeFile('stack.yaml', 'x');
    host.writeFile('old-stack.yaml', text('a'));
    host.pickNext('stack.yaml', 'old-stack.yaml');

    await files.open();
    await settle();

    expect(registry.documents().map((document) => document.store.name())).toEqual([
      'stack',
      'old-stack.yaml',
    ]);
    expect(files.messages()).toEqual([]);
  });

  it('imports a file with any name before the ending when its format was chosen', async () => {
    await setUp(undefined, [importingYaml(notADiagram)]);
    host.writeFile('other.yaml', 'a');
    host.writeFile('old.yaml', text('b'));
    host.pickNext('other.yaml', 'old.yaml');

    await files.importFiles({ label: 'Lines', patterns: ['*stack.yaml'] });
    await settle();

    expect(files.messages()).toEqual([]);
    expect(registry.documents().map(({ store }) => [store.name(), store.file()?.name])).toEqual([
      ['other', undefined],
      ['old.yaml', 'old.yaml'],
    ]);
  });

  const LINES = { label: 'Lines', patterns: ['*.mmd', '*.mermaid'] };

  it('imports a file of another format than the chosen one, as Open does', async () => {
    await setUp();
    host.writeFile('a.mmd', 'a');
    host.pickNext('a.mmd');

    await files.importFiles({ label: 'Other', patterns: ['*stack.yaml'] });
    await settle();

    expect(files.messages()).toEqual([]);
    expect(store().name()).toBe('a');
    expect(store().file()).toBeNull();
  });

  it('imports the files picked in a dialog for one format, as Open reads them', async () => {
    await setUp();
    host.writeFile('a.mmd', 'a');
    host.writeFile('b.mermaid', 'b');
    host.pickNext('a.mmd', 'b.mermaid');
    const open = vi.spyOn(host, 'open');

    await files.importFiles(LINES);
    await settle();

    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: [{ description: 'Lines', patterns: ['*.mmd', '*.mermaid'] }],
        multiple: true,
      }),
    );
    expect(registry.documents().map(({ store }) => [store.name(), store.file()])).toEqual([
      ['a', null],
      ['b', null],
    ]);
  });

  it('changes nothing when the import is cancelled', async () => {
    await setUp();
    host.cancelNextDialog();

    await files.importFiles(LINES);

    expect(registry.documents()).toEqual([]);
    expect(files.messages()).toEqual([]);
  });

  it('says why the dialog of an import failed', async () => {
    await setUp();
    vi.spyOn(host, 'open').mockRejectedValue(new HostError('other', 'No dialog.'));

    await files.importFiles(LINES);

    expect(files.messages().map(({ text }) => text)).toEqual([
      'The file could not be opened: No dialog.',
    ]);
  });

  it('says where a file of another tool cannot be read', async () => {
    await setUp();

    await drop('shop.mermaid', '!');

    expect(registry.documents()).toEqual([]);
    expect(alerts().join()).toContain(
      '"shop.mermaid" could not be opened: Line 2, column 3: Unexpected text',
    );
  });

  it.each([
    ['other: x', 'second'],
    ['anything else', 'first'],
  ])('lets the content %j choose between kinds that import the same files', async (content, by) => {
    const importing = (title: string, accepts?: Importer<Boxes>['accepts']) => ({
      ...editor,
      id: title,
      load: async () => ({
        ...(await boxEditor.load()),
        kind: {
          ...kind,
          importers: [
            {
              ...importer,
              accepts,
              import: () => ({ model: { title, boxes: [] }, notes: [] }),
            },
          ],
        },
      }),
    });
    await setUp(undefined, [
      importing('first'),
      importing('second', ([file]) => file!.content.startsWith('other')),
    ]);

    await drop('shop.mmd', content);

    expect(store().model()).toEqual({ title: by, boxes: [] });
  });

  it.each([
    ['diagram.json', 'diagram.boxes'],
    ['a.boxes.json', 'a.boxes'],
  ])('opens %s and saves it as YAML beside it, never into it', async (name, suggested) => {
    await setUp();
    host.writeFile(name, text('a'));
    host.pickNext(name);
    await files.open();
    await settle();
    await change();

    await files.save();

    expect(host.readFile(name)).toBe(text('a'));
    expect(host.readFile(suggested)).toBe(text('a', 'b'));
    expect(store().file()?.name).toBe(suggested);
    expect(store().dirty()).toBe(false);
  });

  it('makes Save the primary button while the document has changes', async () => {
    await setUp();
    await openFile();
    const clean = button('save')!.className;

    await change();
    expect(button('save')!.className).not.toBe(clean);

    button('save')!.click();
    await settle();

    expect(button('save')!.className).toBe(clean);
    expect(host.readFile(FILE)).toBe(text('a', 'b'));
    expect(store().dirty()).toBe(false);
  });

  it('opens, saves and saves as with the shortcuts, and keeps the browser dialogs away', async () => {
    await setUp();
    host.pickNext(FILE);
    expect((await press('o')).defaultPrevented).toBe(true);
    expect(store().name()).toBe(FILE);

    await change();
    expect((await press('s', { metaKey: true })).defaultPrevented).toBe(true);
    expect(host.readFile(FILE)).toBe(text('a', 'b'));

    host.saveNextAs('b.boxes');
    await press('S', { ctrlKey: true, shiftKey: true });
    expect(host.readFile('b.boxes')).toBe(text('a', 'b'));
    expect(store().name()).toBe('b.boxes');
    expect(store().file()?.name).toBe('b.boxes');
  });

  it('opens, saves and saves as with the shortcuts from a field', async () => {
    await setUp();
    const input = document.body.appendChild(document.createElement('input'));
    const pressInField = async (key: string, shiftKey = false) => {
      const init = { key, shiftKey, ctrlKey: true, bubbles: true, cancelable: true };
      const event = new KeyboardEvent('keydown', init);
      input.dispatchEvent(event);
      await settle();
      return event;
    };

    host.pickNext(FILE);
    expect((await pressInField('o')).defaultPrevented).toBe(true);
    expect(store().name()).toBe(FILE);

    await change();
    expect((await pressInField('s')).defaultPrevented).toBe(true);
    expect(host.readFile(FILE)).toBe(text('a', 'b'));

    host.saveNextAs('b.boxes');
    expect((await pressInField('S', true)).defaultPrevented).toBe(true);
    expect(host.readFile('b.boxes')).toBe(text('a', 'b'));
    input.remove();
  });

  it('suggests the ending of the kind for a new document', async () => {
    await setUp();
    await registry.create(editor);

    await files.save();

    expect(host.readFile('Untitled.boxes')).toBeDefined();
    expect(store().name()).toBe('Untitled.boxes');
  });

  it('shows the notes of the reader as the notice of the opened document', async () => {
    await setUp();
    const first = await openFile();
    vi.spyOn(kind, 'parse').mockReturnValueOnce({
      model: { title: 't', boxes: [] },
      notes: ['Converted.', 'One box was dropped.'],
    });
    host.writeFile('old.boxes', text());
    host.pickNext('old.boxes');

    await files.open();
    await settle();

    expect(store().name()).toBe('old.boxes');
    expect(store().notice()).toBe('Converted. One box was dropped.');
    expect(first.store.notice()).toBeNull();
    expect(files.messages()).toEqual([]);
  });

  it.each([
    ['cancelled', () => host.cancelNextDialog()],
    ['failed', () => host.failNextWrite('no-space')],
  ])('keeps the document unsaved when save as is %s', async (_, arrange) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await setUp();
    await openFile();
    await change();
    arrange();

    await files.saveAs();

    expect(store().dirty()).toBe(true);
    expect(store().file()?.name).toBe(FILE);
  });

  it('shows why a save failed and keeps the document unsaved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await setUp();
    await openFile();
    await change();
    host.failNextWrite('no-space');

    await files.save();
    await settle();

    expect(store().error()).toBe('"a.boxes" could not be saved: The write failed: no-space.');
    expect(store().dirty()).toBe(true);
    expect(host.readFile(FILE)).toBe(text('a'));
  });

  it('counts a document as saved only when the write has finished, and saves it once at a time', async () => {
    await setUp();
    await openFile();
    await change();
    const write = host.save.bind(host);
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const save = vi.spyOn(host, 'save').mockImplementation(async (...args) => {
      await gate;
      return write(...args);
    });

    const first = files.save();
    await files.save();
    expect(store().dirty()).toBe(true);
    finish();
    await first;

    expect(save).toHaveBeenCalledOnce();
    expect(store().dirty()).toBe(false);
  });

  it.each([
    ['cancel', text('theirs'), true],
    [null, text('theirs'), true],
    ['overwrite', text('a', 'b'), false],
  ])(
    'asks before it overwrites a file that changed on disk (%s)',
    async (answer, content, dirty) => {
      await setUp();
      await openFile();
      await change();
      host.writeFile(FILE, text('theirs'));
      if (answer) host.answerNext(answer);
      else host.cancelNextDialog();

      await files.save();

      expect(host.questions).toHaveLength(1);
      expect(host.readFile(FILE)).toBe(content);
      expect(store().dirty()).toBe(dirty);
    },
  );

  it('saves beside a file that changed on disk when asked to', async () => {
    await setUp();
    await openFile();
    await change();
    host.writeFile(FILE, text('theirs'));
    host.answerNext('save-as');
    host.saveNextAs('mine.boxes');

    await files.save();

    expect(host.readFile(FILE)).toBe(text('theirs'));
    expect(host.readFile('mine.boxes')).toBe(text('a', 'b'));
    expect(store().name()).toBe('mine.boxes');
  });

  it.each([
    ['is no diagram', 'just text', 'it has no field "kind"'],
    ['is not YAML', 'kind: [', 'at line 1'],
    ['has a wrong value', '{"kind":"boxes","boxes":1}', 'boxes must be a list'],
  ])('shows the error of a file that %s and leaves the documents', async (_, content, error) => {
    await setUp();
    const before = await openFile();
    await change();
    host.writeFile('broken.boxes', content);
    host.pickNext('broken.boxes');

    await files.open();
    await settle();

    expect(registry.documents()).toHaveLength(1);
    expect(registry.active()).toBe(before);
    expect(before.store.dirty()).toBe(true);
    expect(before.store.error()).toBeNull();
    expect(alerts()[0]).toContain('"broken.boxes" could not be opened:');
    expect(alerts()[0]).toContain(error);

    files.dismiss();
    await settle();
    expect(alerts()).toEqual([]);
  });

  it('opens what the host asks for, e.g. dropped files, until it is destroyed', async () => {
    await setUp();

    host.requestOpen(FILE);
    await settle();
    expect(registry.documents().map((open) => open.store.name())).toEqual([FILE]);

    fixture.destroy();
    host.requestOpen(FILE);
    await settle();
    expect(registry.documents()).toHaveLength(1);
  });

  it('saves a file that cannot be written in place with save as', async () => {
    await setUp();
    await files.receive({ ref: { name: 'up.boxes', readOnly: true }, content: text('a') });
    const save = vi.spyOn(host, 'save');

    await files.save();

    expect(save).not.toHaveBeenCalled();
    expect(host.readFile('up.boxes')).toBe(text('a'));
  });

  it('brings the tab of an open file to the front, with its changes', async () => {
    await setUp();
    const first = await openFile();
    await change();
    await drop('b.boxes', text('b'));

    await openFile();

    expect(registry.documents()).toHaveLength(2);
    expect(registry.active()).toBe(first);
    expect(first.store.model()).toEqual({ title: 't', boxes: ['a', 'b'] });
  });

  it('opens another file of the same name in its own tab', async () => {
    await setUp();
    await files.receive({ ref: { name: FILE, key: 'x' }, content: text('a') });

    await files.receive({ ref: { name: FILE, key: 'y' }, content: text('b') });

    expect(registry.documents()).toHaveLength(2);
    expect(store().model()).toEqual({ title: 't', boxes: ['b'] });
  });

  it('opens a file without a key in a new tab each time', async () => {
    await setUp();
    const upload = { ref: { name: FILE, readOnly: true }, content: text('a') };

    await files.receive(upload);
    await files.receive(upload);

    expect(registry.documents()).toHaveLength(2);
  });

  it('offers no file action when the host has no files', async () => {
    await setUp(HOST_ABILITIES.filter((ability) => ability === 'document-session'));
    await registry.create(editor);
    await settle();

    expect(button('open')).toBeNull();
    expect(button('save')).toBeNull();
    expect((await press('s')).defaultPrevented).toBe(false);
  });

  it('opens the files of the last session and says which it could not', async () => {
    await setUp();
    host.writeFile('b.boxes', text('b'));
    host.pickNext(FILE, 'b.boxes');
    await files.open();
    await settle();
    host.removeFile('b.boxes');
    host.closeWindow();
    const next = new MemoryHost({ windowOf: host, files: { [FILE]: text('a') } });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: next }, provideEditorKinds(editor)],
    });
    registry = TestBed.inject(DocumentRegistry);
    fixture = TestBed.createComponent(Shell);
    actions = TestBed.createComponent(FileActions);
    await settle();

    await vi.waitFor(() => expect(TestBed.inject(DocumentFiles).messages()).toHaveLength(1));
    await settle();

    expect(registry.documents().map(({ store }) => store.name())).toEqual([FILE]);
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('b.boxes');
  });
});
