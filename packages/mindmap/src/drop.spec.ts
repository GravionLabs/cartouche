import { describe, expect, it } from 'vitest';
import type { Point } from '@gravionlabs/cartouche-format';
import { dropPlaceOf } from './drop';
import { layoutMindMap } from './layout';
import { parseMindMap } from './parse';
import { chain, MAX_BRANCH_LEVELS } from './testing-depth';

// a, b and c are on the right, d, e and f on the left; a has two children.
const MAP = parseMindMap(`kind: mindmap
version: 1
name: Map
root:
  id: root
  text: Root
  children:
    - id: a
      text: A
      children:
        - id: a1
          text: A1
        - id: a2
          text: A2
    - id: b
      text: B
    - id: c
      text: C
    - id: d
      text: D
    - id: e
      text: E
    - id: f
      text: F
    - id: g
      text: G
`);
const layout = layoutMindMap(MAP);
const box = (id: string) => layout.elements.get(id)!;
const on = (id: string): Point => ({
  x: box(id).x + box(id).width / 2,
  y: box(id).y + box(id).height / 2,
});
const above = (id: string, by = 2): Point => ({ x: on(id).x, y: box(id).y - by });
const below = (id: string, by = 2): Point => ({
  x: on(id).x,
  y: box(id).y + box(id).height + by,
});
const drop = (id: string, at: Point) => dropPlaceOf(MAP, layout, id, at);

describe('the place a dragged node is dropped at', () => {
  it('is beside or on what is drawn, with a branch folded', () => {
    const folded = layoutMindMap(MAP, new Set(['a']));

    expect(dropPlaceOf(MAP, folded, 'b', on('e'))?.parent).toBe('e');
    const { x, y, width, height } = folded.elements.get('a')!;
    const middle = { x: x + width / 2, y: y + height / 2 };
    expect(dropPlaceOf(MAP, folded, 'b', middle)).toMatchObject({ parent: 'a', place: 2 });
    // Where its hidden children would be, there is no place.
    expect(dropPlaceOf(MAP, folded, 'b', on('a1'))?.parent).not.toBe('a');
  });

  it('is the last child of the node it is dropped on, also of the central one', () => {
    expect(drop('b', on('a'))).toEqual({ parent: 'a', place: 2, mark: { id: 'a', at: 'on' } });
    expect(drop('a1', on('root'))).toEqual({
      parent: 'root',
      place: 7,
      mark: { id: 'root', at: 'on' },
    });
    // Also of its own parent, where it is not the last one already.
    expect(drop('a1', on('a'))).toMatchObject({ parent: 'a', place: 1 });
  });

  it('is the place between two siblings, before the first and after the last', () => {
    expect(drop('c', below('a1'))).toEqual({
      parent: 'a',
      place: 1,
      mark: { id: 'a2', at: 'before' },
    });
    expect(drop('c', above('a1'))).toMatchObject({ parent: 'a', place: 0 });
    expect(drop('c', below('a2'))).toEqual({
      parent: 'a',
      place: 2,
      mark: { id: 'a2', at: 'after' },
    });
  });

  it('counts the places of the central topic in the file, on both sides of it', () => {
    const right = MAP.root.children.filter((child) => box(child.id).x > 0).map(({ id }) => id);
    const left = MAP.root.children.filter((child) => box(child.id).x < 0).map(({ id }) => id);
    expect(right[0]).toBe('a');
    expect(left.length).toBeGreaterThan(1);
    // Before the second one on the left, without the dragged `a1`, which is no child of the root.
    const second = left[1]!;
    expect(drop('a1', above(second))).toEqual({
      parent: 'root',
      place: MAP.root.children.findIndex((child) => child.id === second),
      mark: { id: second, at: 'before' },
    });
  });

  it('is nothing on its own branch, away from all, and where it already is', () => {
    expect(drop('a', on('a'))).toBeUndefined();
    expect(drop('a', on('a2'))).toBeUndefined();
    expect(drop('a', { x: 5000, y: 5000 })).toBeUndefined();
    expect(drop('a2', on('a'))).toBeUndefined();
    expect(drop('a1', above('a2'))).toBeUndefined();
    expect(drop('a2', below('a1'))).toBeUndefined();
  });

  it('is nothing for the central topic and for an unknown node', () => {
    expect(drop('root', on('a'))).toBeUndefined();
    expect(drop('nothing', on('a'))).toBeUndefined();
  });

  it('is nothing where the branch would get too deep', () => {
    const deep = {
      ...MAP,
      root: {
        ...MAP.root,
        children: [chain(MAX_BRANCH_LEVELS - 1).root, { id: 'x', text: 'X', children: [] }],
      },
    };
    const places = layoutMindMap(deep);
    let end = deep.root.children[0]!;
    while (end.children.length > 0) end = end.children[0]!;
    const { x, y, width, height } = places.elements.get(end.id)!;
    expect(dropPlaceOf(deep, places, 'x', { x: x + width / 2, y: y + height / 2 })).toBeUndefined();
  });
});
