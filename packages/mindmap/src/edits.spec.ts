import { describe, expect, it } from 'vitest';
import { addChild, addSibling, changeNode, moveNode, removeNode } from './edits';
import type { MindMap, MindMapNode } from './model';
import { parseMindMap } from './parse';
import { serializeMindMap } from './serialize';
import { chain, MAX_BRANCH_LEVELS } from './testing-depth';

const TRIP = parseMindMap(`kind: mindmap
version: 1
name: Trip
root:
  id: trip
  text: Trip
  children:
    - id: pack
      text: Pack
      color: blue
    - id: book
      text: Book
      children:
        - id: train
          text: Train
        - id: hotel
          text: Hotel
`);

/** The tree as nested ids, e.g. `trip(pack book(train hotel))`. */
const shape = ({ id, children }: MindMapNode): string =>
  children.length > 0 ? `${id}(${children.map(shape).join(' ')})` : id;
const of = (map: MindMap) => shape(map.root);
const readable = (map: MindMap) => expect(parseMindMap(serializeMindMap(map))).toEqual(map);

describe('adding nodes', () => {
  it('adds a child at a place, else after the others', () => {
    expect(of(addChild(TRIP, 'book', { text: 'Car' }, 0))).toBe('trip(pack book(car train hotel))');
    expect(of(addChild(TRIP, 'book', { text: 'Car' }, 1))).toBe('trip(pack book(train car hotel))');
    expect(of(addChild(TRIP, 'book', { text: 'Car' }))).toBe('trip(pack book(train hotel car))');
    expect(of(addChild(TRIP, 'pack', { text: 'Bag' }))).toBe('trip(pack(bag) book(train hotel))');
    expect(of(TRIP)).toBe('trip(pack book(train hotel))');
  });

  it('gives an id that no node has, and a color of the format only', () => {
    const next = addChild(TRIP, 'trip', { text: 'Pack', color: '#00ff00' });

    expect(next.root.children.at(-1)).toEqual({
      id: 'pack-2',
      text: 'Pack',
      color: '#00ff00',
      children: [],
    });
    expect(addChild(TRIP, 'trip', { text: '!?' }).root.children.at(-1)!.id).toBe('node');
    expect(addChild(TRIP, 'trip', { text: 'a', color: '#zz' }).root.children.at(-1)).toEqual({
      id: 'a',
      text: 'a',
      children: [],
    });
    readable(next);
  });

  it('adds a sibling before or after a node', () => {
    expect(of(addSibling(TRIP, 'train', 'before', { text: 'Car' }))).toBe(
      'trip(pack book(car train hotel))',
    );
    expect(of(addSibling(TRIP, 'train', 'after', { text: 'Car' }))).toBe(
      'trip(pack book(train car hotel))',
    );
  });

  it('returns the same map for an unknown node, a wrong place, no text and the root', () => {
    expect(addChild(TRIP, 'nobody', { text: 'a' })).toBe(TRIP);
    for (const place of [-1, 3, 0.5, NaN]) {
      expect(addChild(TRIP, 'book', { text: 'a' }, place)).toBe(TRIP);
    }
    expect(addChild(TRIP, 'book', { text: '' })).toBe(TRIP);
    expect(addSibling(TRIP, 'trip', 'before', { text: 'a' })).toBe(TRIP);
    expect(addSibling(TRIP, 'trip', 'after', { text: 'a' })).toBe(TRIP);
    expect(addSibling(TRIP, 'nobody', 'after', { text: 'a' })).toBe(TRIP);
  });
});

describe('changing a node', () => {
  it('changes text and color, and keeps the id and the children', () => {
    const next = changeNode(TRIP, 'book', { text: 'Reserve', color: 'red' });

    expect(next.root.children[1]).toMatchObject({ id: 'book', text: 'Reserve', color: 'red' });
    expect(next.root.children[1]!.children).toBe(TRIP.root.children[1]!.children);
    expect(next.root.children[0]).toBe(TRIP.root.children[0]);
    expect(changeNode(TRIP, 'trip', { text: 'Tour' }).root.text).toBe('Tour');
    readable(next);
  });

  it('removes a color', () => {
    for (const color of [undefined, '' as never]) {
      const next = changeNode(TRIP, 'pack', { color });
      expect(next.root.children[0]).not.toHaveProperty('color');
      readable(next);
    }
  });

  it('returns the same map when nothing changes', () => {
    expect(changeNode(TRIP, 'pack', { text: 'Pack', color: 'blue' })).toBe(TRIP);
    expect(changeNode(TRIP, 'pack', {})).toBe(TRIP);
    expect(changeNode(TRIP, 'pack', { text: '' })).toBe(TRIP);
    expect(changeNode(TRIP, 'pack', { text: undefined })).toBe(TRIP);
    expect(changeNode(TRIP, 'pack', { color: 'mauve' as never })).toBe(TRIP);
    expect(changeNode(TRIP, 'book', { color: undefined })).toBe(TRIP);
    expect(changeNode(TRIP, 'nobody', { text: 'a' })).toBe(TRIP);
  });
});

describe('moving a node', () => {
  it('moves it with its branch to another parent and place', () => {
    expect(of(moveNode(TRIP, 'book', 'pack'))).toBe('trip(pack(book(train hotel)))');
    expect(of(moveNode(TRIP, 'hotel', 'trip', 1))).toBe('trip(pack hotel book(train))');
    readable(moveNode(TRIP, 'book', 'pack'));
  });

  it('moves it among its siblings, the place counted without it', () => {
    expect(of(moveNode(TRIP, 'train', 'book', 1))).toBe('trip(pack book(hotel train))');
    expect(of(moveNode(TRIP, 'train', 'book'))).toBe('trip(pack book(hotel train))');
    expect(of(moveNode(TRIP, 'hotel', 'book', 0))).toBe('trip(pack book(hotel train))');
  });

  it('returns the same map for a move that changes nothing or is not allowed', () => {
    expect(moveNode(TRIP, 'train', 'book', 0)).toBe(TRIP);
    expect(moveNode(TRIP, 'hotel', 'book')).toBe(TRIP);
    expect(moveNode(TRIP, 'trip', 'pack')).toBe(TRIP);
    expect(moveNode(TRIP, 'book', 'book')).toBe(TRIP);
    expect(moveNode(TRIP, 'book', 'train')).toBe(TRIP);
    expect(moveNode(TRIP, 'nobody', 'book')).toBe(TRIP);
    expect(moveNode(TRIP, 'pack', 'nobody')).toBe(TRIP);
    expect(moveNode(TRIP, 'pack', 'book', 3)).toBe(TRIP);
    expect(moveNode(TRIP, 'train', 'book', 2)).toBe(TRIP);
  });
});

describe('removing a node', () => {
  it('removes it with its branch', () => {
    expect(of(removeNode(TRIP, 'book'))).toBe('trip(pack)');
    expect(of(removeNode(TRIP, 'train'))).toBe('trip(pack book(hotel))');
    readable(removeNode(TRIP, 'book'));
  });

  it('does not remove the root or an unknown node', () => {
    expect(removeNode(TRIP, 'trip')).toBe(TRIP);
    expect(removeNode(TRIP, 'nobody')).toBe(TRIP);
  });
});

describe('the depth of the tree', () => {
  const full = chain(MAX_BRANCH_LEVELS);

  it('adds up to the deepest level and no further', () => {
    const last = `n${MAX_BRANCH_LEVELS}`;
    const before = `n${MAX_BRANCH_LEVELS - 1}`;

    expect(addChild(full, last, { text: 'a' })).toBe(full);
    readable(addChild(full, before, { text: 'a' }));
    expect(addChild(full, before, { text: 'a' })).not.toBe(full);
  });

  it('does not move a branch so that it gets too deep', () => {
    const wide = addChild(addChild(full, 'n0', { text: 'a' }), 'a', { text: 'b' });

    // Branch a(b) has one level below itself.
    expect(moveNode(wide, 'a', `n${MAX_BRANCH_LEVELS - 1}`)).toBe(wide);
    const moved = moveNode(wide, 'a', `n${MAX_BRANCH_LEVELS - 2}`);
    expect(moved).not.toBe(wide);
    readable(moved);
  });
});
