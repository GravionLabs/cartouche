import type { MindMap, MindMapNode } from '@gravionlabs/cartouche-mindmap';
import type { SearchableElement } from '../../documents/editor-kind';

/** The nodes by their text, in the order of the file, the folded ones too. */
export function searchableMindMapElements({ root }: MindMap): readonly SearchableElement[] {
  const found = ({ id, text, children }: MindMapNode): readonly SearchableElement[] => [
    { id, texts: [text.replace(/\s+/g, ' ')] },
    ...children.flatMap(found),
  ];
  return found(root);
}
