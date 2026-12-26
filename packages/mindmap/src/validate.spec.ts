import { describe, expect, it } from 'vitest';
import { mindMapKind } from './kind';
import type { MindMap, MindMapNode } from './model';
import { validateMindMap } from './validate';

const node = (id: string, text: string, ...children: MindMapNode[]): MindMapNode => ({
  id,
  text,
  children,
});
const map = (root: MindMapNode): MindMap => ({ kind: 'mindmap', version: 1, name: 'A', root });

describe('validation of mind maps', () => {
  it('finds nothing in a map with distinct texts among siblings', () => {
    // The same text is fine for cousins and for a parent and its child.
    const tidy = map(
      node('r', 'x', node('a', 'a', node('a1', 'x')), node('b', 'b', node('b1', 'x'))),
    );

    expect(validateMindMap(tidy)).toEqual([]);
  });

  it('warns of a text that is empty or only white space', () => {
    const blank = map(node('r', '', node('a', ' \n\t'), node('b', ' \n\t')));

    expect(validateMindMap(blank)).toEqual([
      {
        severity: 'warning',
        code: 'empty-text',
        message: 'The node "r" has an empty text',
        elementId: 'r',
        path: ['root', 'text'],
      },
      expect.objectContaining({
        code: 'empty-text',
        elementId: 'a',
        path: ['root', 'children', 0, 'text'],
      }),
      expect.objectContaining({ code: 'empty-text', elementId: 'b' }),
    ]);
  });

  it('warns of each child but the first with the text of another child of the node', () => {
    const twice = map(
      node('r', 'r', node('p', 'p', node('a', 'same'), node('b', 'Same'), node('c', 'same'))),
    );

    expect(validateMindMap(twice)).toEqual([
      {
        severity: 'warning',
        code: 'duplicate-sibling-text',
        message: 'More than one child of the node "p" has the text "same"',
        elementId: 'c',
        path: ['root', 'children', 0, 'children', 2, 'text'],
      },
    ]);
  });

  it('is what the kind reports', () => {
    const twice = map(node('r', 'r', node('a', 'same'), node('b', 'same')));

    expect(mindMapKind.validate(twice)).toEqual(validateMindMap(twice));
    expect(mindMapKind.validate(twice)).toHaveLength(1);
  });
});
