import {
  diffMindMaps,
  mindMapKind,
  parseMindMap,
  serializeMindMap,
} from '@gravionlabs/cartouche-mindmap';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';

const map = (root: string, head = 'name: Trip') =>
  parseMindMap(`kind: mindmap\nversion: 1\n${head}\nroot: ${root}\n`);

/** A root with the branches `a` (with `a1`, `a2`), `b` and `c`. */
const OLD = map(`
  id: r
  text: Trip
  children:
    - id: a
      text: A
      children:
        - { id: a1, text: A1 }
        - { id: a2, text: A2 }
    - { id: b, text: B }
    - { id: c, text: C }`);

const changesTo = (root: string) => diffMindMaps(OLD, map(root)).changes;

describe('diffMindMaps', () => {
  it('reports added, removed and changed topics by their id, with no position', () => {
    const to = map(`
      id: r
      text: Trip
      children:
        - id: a
          text: Arrive
          children:
            - { id: a1, text: A1, color: red }
            - { id: a3, text: A3 }
        - { id: b, text: B }
        - { id: c, text: C }`);

    expect(diffMindMaps(OLD, to)).toEqual({
      positionsChanged: 0,
      changes: [
        { change: 'removed', element: 'topic', name: 'A2', id: 'a2' },
        { change: 'added', element: 'topic', name: 'A3', id: 'a3' },
        {
          change: 'changed',
          element: 'topic',
          name: 'Arrive',
          id: 'a',
          fields: [{ field: 'text', old: 'A', new: 'Arrive' }],
        },
        {
          change: 'changed',
          element: 'topic',
          name: 'A1',
          id: 'a1',
          fields: [{ field: 'color', old: null, new: 'red' }],
        },
      ],
    });
  });

  it('reports a moved branch once, with its new parent', () => {
    const changes = changesTo(`
      id: r
      text: Trip
      children:
        - { id: b, text: B, children: [{ id: a, text: A, children: [{ id: a1, text: A1 }, { id: a2, text: A2 }] }] }
        - { id: c, text: C }`);

    expect(changes).toEqual([
      {
        change: 'changed',
        element: 'topic',
        name: 'A',
        id: 'a',
        fields: [{ field: 'parent', old: 'r', new: 'b' }],
      },
    ]);
  });

  it('reports a changed order among the same siblings, only for the one that moved', () => {
    const changes = changesTo(`
      id: r
      text: Trip
      children:
        - { id: c, text: C }
        - { id: a, text: A, children: [{ id: a1, text: A1 }, { id: a2, text: A2 }] }
        - { id: b, text: B }`);

    expect(changes).toEqual([
      {
        change: 'changed',
        element: 'topic',
        name: 'C',
        id: 'c',
        fields: [{ field: 'order', old: 'after B', new: 'first' }],
      },
    ]);
  });

  it('does not call it a new order when a sibling was added or removed before', () => {
    const changes = changesTo(`
      id: r
      text: Trip
      children:
        - { id: d, text: D }
        - { id: b, text: B }
        - { id: c, text: C }`);

    expect(changes.map(({ change, id }) => `${change} ${id}`)).toEqual([
      'removed a',
      'removed a1',
      'removed a2',
      'added d',
    ]);
  });

  it('reports the name and the description of the map', () => {
    const to = { ...OLD, name: 'Journey', description: 'Soon' };

    expect(diffMindMaps(OLD, to).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Journey',
        fields: [
          { field: 'name', old: 'Trip', new: 'Journey' },
          { field: 'description', old: null, new: 'Soon' },
        ],
      },
    ]);
  });

  it('matches a root that became a branch of a new one', () => {
    const to = map(`{ id: top, text: Year, children: [{ id: r, text: Trip }] }`);

    expect(diffMindMaps(map('{ id: r, text: Trip }'), to).changes).toEqual([
      { change: 'added', element: 'topic', name: 'Year', id: 'top' },
      {
        change: 'changed',
        element: 'topic',
        name: 'Trip',
        id: 'r',
        fields: [{ field: 'parent', old: null, new: 'top' }],
      },
    ]);
  });

  it('is what the kind compares with', () => {
    const to = map('{ id: r, text: Trip }');
    expect(mindMapKind.diff!(OLD, to)).toEqual(diffMindMaps(OLD, to));
  });

  it('finds no change between a map and itself', () => {
    fc.assert(
      fc.property(mindMaps, (model) => {
        // Read again: the same map in other objects.
        expect(diffMindMaps(model, parseMindMap(serializeMindMap(model)))).toEqual({
          changes: [],
          positionsChanged: 0,
        });
      }),
      RUNS,
    );
  });
});
