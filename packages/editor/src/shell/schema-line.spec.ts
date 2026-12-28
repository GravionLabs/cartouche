// The schema line of a file (ADR 0569) through opening, saving, watching and restoring.
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { readYaml, writeYaml } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import type { DocumentStore } from '../documents/document-store';
import { DRAFT_PAUSE, DraftStore } from '../documents/draft-store';
import { provideEditorKinds } from '../documents/editor-kind';
import { FileSessionStore } from '../documents/file-session';
import { FileWatch } from '../documents/file-watch';
import { addBox, boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { classDiagramEditor } from '../kinds/class/class-diagram-editor';
import type { Draft } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from './document-files';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

const kind = {
  ...boxKind,
  filePatterns: ['*.yaml'],
  parse: (text: string) => {
    const { title, boxes } = readYaml(text) as Boxes;
    return { model: { title, boxes }, notes: [] as string[] };
  },
  serialize: ({ title, boxes }: Boxes) => writeYaml({ kind: 'boxes', title, boxes }),
};
const editor = { ...boxEditor, load: async () => ({ ...(await boxEditor.load()), kind }) };

const LINE = '# yaml-language-server: $schema=https://example.test/a.json';
const plain = (...boxes: string[]) => kind.serialize({ title: 't', boxes });
const lined = (...boxes: string[]) => `${LINE}\n${plain(...boxes)}`;
const FILE = 'a.yaml';

describe('the schema line of a file', () => {
  let host: MemoryHost;
  let registry: DocumentRegistry;
  let files: DocumentFiles;

  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  const settle = async (ms = 10) => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, ms));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const program = (next: MemoryHost) => {
    host = next;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideMemoryStorage(storage),
        { provide: HOST, useValue: next },
        provideEditorKinds(editor),
      ],
    });
    registry = TestBed.inject(DocumentRegistry);
    files = TestBed.inject(DocumentFiles);
    TestBed.inject(FileWatch);
  };
  const setUp = async (content = lined('a')) => {
    program(new MemoryHost({ files: { [FILE]: content } }));
    await settle();
  };
  const open = async () => {
    host.pickNext(FILE);
    await files.open();
    await settle();
    return registry.active()!;
  };
  const store = () => registry.active()!.store as DocumentStore<Boxes>;
  const edit = async (box: string) => {
    store().apply(addBox(box));
    await settle();
  };

  it('is kept by opening and saving, and by save as', async () => {
    await setUp();
    await open();
    expect(store().dirty()).toBe(false);

    await edit('b');
    await files.save();

    expect(host.readFile(FILE)).toBe(lined('a', 'b'));
    expect(store().dirty()).toBe(false);

    host.saveNextAs('b.yaml');
    await files.saveAs();
    expect(host.readFile('b.yaml')).toBe(lined('a', 'b'));
    expect(store().dirty()).toBe(false);
  });

  it('is still there, and unsaved, after a save that failed', async () => {
    await setUp();
    await open();
    await edit('b');
    vi.spyOn(host, 'save').mockRejectedValue(new Error('no'));

    await files.save();

    expect(store().dirty()).toBe(true);
    expect(store().fileText()).toBe(lined('a', 'b'));
    expect(store().recoveryText()).toBe(lined('a', 'b'));
  });

  it('counts a line changed while the file was written as unsaved', async () => {
    await setUp();
    await open();
    await edit('b');
    const save = host.save.bind(host);
    vi.spyOn(host, 'save').mockImplementation(async (ref, content, options) => {
      store().takeOverSchemaLine(null);
      return save(ref, content, options);
    });

    await files.save();

    expect(host.readFile(FILE)).toBe(lined('a', 'b'));
    expect(store().dirty()).toBe(true);
  });

  it.each([
    ['added', plain('a'), lined('a'), LINE],
    ['changed', lined('a'), `${LINE}2\n${plain('a')}`, `${LINE}2`],
    ['removed', lined('a'), plain('a'), null],
  ])('is taken over when it alone was %s on disk', async (_, before, after, line) => {
    await setUp(before);
    await open();

    host.writeFile(FILE, after);
    await settle();

    expect(store().schemaLine()).toBe(line);
    expect(store().notice()).toContain('was reloaded');
    expect(store().dirty()).toBe(false);
  });

  it('is asked about when it was changed on disk and there are changes here', async () => {
    await setUp();
    await open();
    await edit('b');

    host.writeFile(FILE, plain('a'));
    await settle();

    expect(TestBed.inject(FileWatch).changes().size).toBe(1);
    expect(store().schemaLine()).toBe(LINE);

    await TestBed.inject(FileWatch).reload(registry.active()!);
    expect(store().schemaLine()).toBeNull();
    expect(store().dirty()).toBe(false);
  });

  it('keeps a line changed here while the changed file was read, and asks', async () => {
    await setUp();
    await open();
    const read = host.read.bind(host);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(host, 'read').mockImplementation(async (ref) => {
      const file = await read(ref);
      await gate;
      return file;
    });
    host.writeFile(FILE, lined('c'));
    await settle();

    store().takeOverSchemaLine(`${LINE}2`);
    release();
    await settle();

    expect(store().fileText()).toBe(`${LINE}2\n${plain('a')}`);
    expect(TestBed.inject(FileWatch).changes().size).toBe(1);
  });

  it('asks about no change when a file with the line is opened or saved', async () => {
    await setUp();
    await open();
    await edit('b');
    await files.save();
    // The watcher reports what was just written.
    host.writeFile(FILE, lined('a', 'b'));
    await settle();

    expect(TestBed.inject(FileWatch).changes().size).toBe(0);
    expect(store().notice()).toBeNull();
    expect(store().dirty()).toBe(false);
  });

  it('is brought back by a draft, also one of a change of the line alone', async () => {
    await setUp();
    TestBed.inject(DraftStore);
    await settle();
    await open();
    store().takeOverSchemaLine(`${LINE}2`);
    await settle(DRAFT_PAUSE + 100);
    const [draft] = (await host.drafts!.list()) as readonly Draft[];
    expect(draft?.content).toBe(`${LINE}2\n${plain('a')}`);

    host.closeWindow();
    program(new MemoryHost({ windowOf: host, files: { [FILE]: lined('a') } }));
    const drafts = TestBed.inject(DraftStore);
    await vi.waitFor(() => expect(drafts.ready()).toBe(true));
    await settle();

    expect(store().schemaLine()).toBe(`${LINE}2`);
    expect(store().dirty()).toBe(true);
    expect(store().diverged()).toBe(false);
  });

  it('is brought back by a restored session', async () => {
    await setUp();
    await TestBed.inject(FileSessionStore).restored;
    await settle();
    await open();

    host.closeWindow();
    program(new MemoryHost({ windowOf: host, files: { [FILE]: lined('a') } }));
    await TestBed.inject(FileSessionStore).restored;
    await settle();

    expect(store().schemaLine()).toBe(LINE);
    expect(store().dirty()).toBe(false);
  });

  it('is not in the JSON export', async () => {
    const { kind: classKind } = await classDiagramEditor.load();
    const text = `${LINE}\n${classKind.serialize(classKind.create('C'))}`;
    const { model } = classKind.parse(text);
    const json = classKind.exporters.find(({ id }) => id === 'json')!;

    const made = await json.export(model, { baseName: 'c' });
    expect(made).toHaveLength(1);
    expect(made[0]!.content).not.toContain('yaml-language-server');
  });
});
