import { TestBed } from '@angular/core/testing';
import type { Importer } from '@gravionlabs/cartouche-format';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from './document-files';

const DIAGRAM = (title: string) => `kind: boxes\ntitle: ${title}`;

/** Its model has the names of the files it was given, in their order. */
const importer = (id: string, more: Partial<Importer<Boxes>> = {}): Importer<Boxes> => ({
  id,
  label: id,
  filePatterns: ['*.src'],
  import: (files) => ({ model: { title: id, boxes: files.map(({ name }) => name) }, notes: [] }),
  ...more,
});
const code = importer('code', { together: true });
const mermaid = importer('mermaid', { filePatterns: ['*.mmd'] });

const editorOf = (...importers: Importer<Boxes>[]): DiagramEditorKind => ({
  ...boxEditor,
  imports: importers.map(({ label, filePatterns }) => ({ label, patterns: filePatterns })),
  load: async () => ({
    ...(await boxEditor.load()),
    kind: {
      ...boxKind,
      parse: (text: string) => ({ model: { title: text, boxes: [] }, notes: [] }),
      importers,
    },
  }),
});

describe('files that are picked together', () => {
  let host: MemoryHost;
  let files: DocumentFiles;
  let registry: DocumentRegistry;

  const setUp = (...kinds: DiagramEditorKind[]) => {
    host = new MemoryHost();
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(...kinds)],
    });
    files = TestBed.inject(DocumentFiles);
    registry = TestBed.inject(DocumentRegistry);
  };
  const pick = async (...names: string[]) => {
    for (const name of names) host.writeFile(name, DIAGRAM(name));
    host.pickNext(...names);
    await files.open();
  };
  const tabs = () => registry.documents().map(({ store }) => store.name());
  const boxesOf = (at: number) => (registry.documents()[at]!.store.model() as Boxes).boxes;
  const messages = () => files.messages().map(({ text }) => text);

  it('become one unsaved document named after the first, in the order of the dialog', async () => {
    setUp(editorOf(code));

    await pick('b.src', 'c.src', 'a.src');

    expect(tabs()).toEqual(['b']);
    expect(boxesOf(0)).toEqual(['b.src', 'c.src', 'a.src']);
    const { store } = registry.documents()[0]!;
    expect(store.file()).toBeNull();
    expect(store.dirty()).toBe(true);
  });

  it('open beside diagrams and files of other importers, each at its place', async () => {
    setUp(editorOf(code, mermaid));

    await pick('one.boxes', 'a.src', 'x.mmd', 'two.boxes', 'b.src', 'y.mmd');

    expect(tabs()).toEqual(['one.boxes', 'a', 'x', 'two.boxes', 'y']);
    expect(boxesOf(1)).toEqual(['a.src', 'b.src']);
    expect(messages()).toEqual([]);
  });

  it('stay documents of their own when the importer does not ask for them together', async () => {
    setUp(editorOf(mermaid));

    await pick('x.mmd', 'y.mmd');

    expect(tabs()).toEqual(['x', 'y']);
    expect([boxesOf(0), boxesOf(1)]).toEqual([['x.mmd'], ['y.mmd']]);
  });

  it('become a new document with each dialog', async () => {
    setUp(editorOf(code));

    await pick('a.src', 'b.src');
    await pick('a.src');

    expect([boxesOf(0), boxesOf(1)]).toEqual([['a.src', 'b.src'], ['a.src']]);
  });

  it('go to the importer whose `accepts` takes all of them', async () => {
    const other = importer('other', {
      together: true,
      // Only one of the files tells it.
      accepts: (all) => all.some(({ name }) => name === 'b.src'),
    });
    setUp(editorOf(code), editorOf(other));

    await pick('a.src', 'b.src');

    expect(registry.documents().map(({ store }) => store.model())).toEqual([
      { title: 'other', boxes: ['a.src', 'b.src'] },
    ]);
  });

  it.each([
    [['a.src'], '"a.src" could not be opened: Line 2, column 3: No types.'],
    [['a.src', 'b.src'], '"a.src" and 1 other file could not be opened: No types.'],
    [['a.src', 'b.src', 'c.src'], '"a.src" and 2 other files could not be opened: No types.'],
  ])('give one message and no document when %j cannot be imported', async (names, message) => {
    const failing = importer('code', {
      together: true,
      import: () => {
        throw Object.assign(new Error('No types.'), { range: { line: 2, column: 3 } });
      },
    });
    setUp(editorOf(failing));

    await pick(...names, 'one.boxes');

    expect(messages()).toEqual([message]);
    expect(tabs()).toEqual(['one.boxes']);
  });

  it('are still one document when their chunk only loads at the second try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const editor = editorOf(code);
    const load = vi
      .fn<DiagramEditorKind['load']>(() => editor.load())
      .mockRejectedValueOnce(new Error('offline'));
    setUp({ ...editor, load });
    await pick('a.src', 'b.src');
    expect(messages()).toEqual([
      '"a.src" and 1 other file could not be opened: A part of the editor could not be loaded. Check your connection and try again.',
    ]);
    expect(tabs()).toEqual([]);

    files.retry(files.messages()[0]!);

    await vi.waitFor(() => expect(tabs()).toEqual(['a']));
    expect(boxesOf(0)).toEqual(['a.src', 'b.src']);
    expect(messages()).toEqual([]);
  });
});
