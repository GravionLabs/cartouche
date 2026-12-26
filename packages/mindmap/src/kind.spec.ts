import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mindMapKind } from './kind';
import type { MindMapNode } from './model';
import { parseMindMap } from './parse';
import { mindMaps } from './testing-diagrams';

const TRIP = parseMindMap(`kind: mindmap
version: 1
name: Trip
root:
  id: trip
  text: Trip
  children:
    - id: pack
      text: Pack
    - id: book
      text: Book
      children:
        - id: train
          text: Train
`);

describe('paths of the mind map kind', () => {
  it.each([
    ['trip', ['root']],
    ['pack', ['root', 'children', 0]],
    ['train', ['root', 'children', 1, 'children', 0]],
  ])('maps the node %s to its place and back', (id, path) => {
    expect(mindMapKind.pathOf(TRIP, id)).toEqual(path);
    expect(mindMapKind.elementAt(TRIP, path)).toBe(id);
  });

  it('names the node that a field belongs to', () => {
    expect(mindMapKind.elementAt(TRIP, ['root', 'children', 1, 'text'])).toBe('book');
    expect(mindMapKind.elementAt(TRIP, ['root', 'children'])).toBe('trip');
  });

  it('has nothing for an unknown id or a place outside the tree', () => {
    expect(mindMapKind.pathOf(TRIP, 'nobody')).toBeUndefined();
    expect(mindMapKind.elementAt(TRIP, ['name'])).toBeUndefined();
    expect(mindMapKind.elementAt(TRIP, [])).toBeUndefined();
    expect(mindMapKind.elementAt(TRIP, ['root', 'children', 7])).toBeUndefined();
  });

  it('gives back every node of any tree', () => {
    fc.assert(
      fc.property(mindMaps, (model) => {
        const visit = ({ id, children }: MindMapNode) => {
          expect(mindMapKind.elementAt(model, mindMapKind.pathOf(model, id)!)).toBe(id);
          children.forEach(visit);
        };
        visit(model.root);
      }),
    );
  });
});
