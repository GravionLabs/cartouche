import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor, boxKind } from '../documents/testing-kind';
import type { FileRef } from '../host/host';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentFiles } from './document-files';
import { LinkedFiles } from './linked-files';

describe('LinkedFiles', () => {
  let host: MemoryHost;
  let linked: LinkedFiles;
  let registry: DocumentRegistry;
  const from: FileRef = { name: 'a.boxes' };

  beforeEach(() => {
    host = new MemoryHost({
      files: { 'b.boxes': 'kind: boxes\nb: 1', 'empty.boxes': '', 'c.lines': 'C' },
    });
    // What an importer reads can be opened by the user, but is no diagram to name.
    const editor = { ...boxEditor, imports: [{ label: 'Lines', patterns: ['*.lines'] }] };
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: host }, provideEditorKinds(editor)],
    });
    linked = TestBed.inject(LinkedFiles);
    registry = TestBed.inject(DocumentRegistry);
  });

  const names = () => registry.documents().map(({ store }) => store.name());

  it('opens a file once, also when it is asked for twice at the same time', async () => {
    const results = await Promise.all([linked.open(from, 'b.boxes'), linked.open(from, 'b.boxes')]);

    expect(results).toEqual([null, null]);
    expect(names()).toEqual(['b.boxes']);
  });

  it('keeps the unsaved changes of a file that is open', async () => {
    await linked.open(from, 'b.boxes');
    const { store } = registry.active()!;
    store.apply(() => ({ title: 'kind: boxes', boxes: ['mine: 1'] }));

    await linked.open(from, './b.boxes');

    expect(registry.documents()).toHaveLength(1);
    expect(boxKind.serialize(store.model() as never)).toBe('kind: boxes\nmine: 1');
  });

  it('names the path of a file that is no diagram, and opens the next one', async () => {
    await expect(linked.open(from, './empty.boxes')).resolves.toMatch(
      /^"\.\/empty\.boxes" could not be opened: ./,
    );
    await expect(linked.open(from, 'c.lines')).resolves.toBe(
      '"c.lines" could not be opened: The file does not have the ending of a diagram.',
    );
    expect(names()).toEqual([]);
    expect(TestBed.inject(DocumentFiles).messages()).toEqual([]);

    await expect(linked.open(from, 'b.boxes')).resolves.toBeNull();
    expect(names()).toEqual(['b.boxes']);
  });

  it('opens no tab for a file that the host shows itself', async () => {
    vi.spyOn(host, 'openLinked').mockResolvedValue(null);

    await expect(linked.open(from, 'b.boxes')).resolves.toBeNull();

    expect(names()).toEqual([]);
  });
});
