import { mindMapKind } from '@gravionlabs/cartouche-mindmap';
import { mindMapEditor } from './mindmap-editor';

describe('the entry of the mind map editor', () => {
  it('loads its components only when a document is made, without a layout menu', async () => {
    const module = await mindMapEditor.load();
    const { id, label, filePatterns } = module.kind;

    expect(mindMapEditor).toMatchObject({ id, label, filePatterns });
    // Open offers a file to the importers only when the editor names its ending.
    expect(mindMapEditor.importPatterns).toEqual(
      module.kind.importers?.flatMap((importer) => importer.filePatterns),
    );
    expect(module.kind).toBe(mindMapKind);
    expect(module).not.toHaveProperty('layout');
  });
});
