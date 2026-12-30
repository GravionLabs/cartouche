import { describe, expect, it } from 'vitest';
import { copyMindMapBranches, pasteMindMapBranches } from './clipboard';
import type { MindMapNode } from './model';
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
`);

/** The tree as nested ids. */
const shape = ({ id, children }: MindMapNode): string =>
  children.length > 0 ? `${id}(${children.map(shape).join(' ')})` : id;

describe('copy and paste of branches', () => {
  it('copies the selected branches in the order of the file, each node once', () => {
    const copy = copyMindMapBranches(TRIP, ['train', 'book', 'pack', 'nobody'])!;

    expect(shape(copy.root)).toBe('copy(pack book(train))');
    expect(parseMindMap(serializeMindMap(copy))).toEqual(copy);
  });

  it('gives the holder of the copy an id that no copied node has', () => {
    const map = parseMindMap(
      'kind: mindmap\nversion: 1\nname: A\nroot: { id: r, text: A, children: [{ id: copy, text: c }] }\n',
    );

    expect(shape(copyMindMapBranches(map, ['copy'])!.root)).toBe('copy-2(copy)');
  });

  it('copies nothing when nothing is selected', () => {
    expect(copyMindMapBranches(TRIP, [])).toBeUndefined();
    expect(copyMindMapBranches(TRIP, ['nobody'])).toBeUndefined();
  });

  it('copies the root with the whole tree', () => {
    expect(shape(copyMindMapBranches(TRIP, ['trip', 'pack'])!.root)).toBe(
      'copy(trip(pack book(train)))',
    );
  });

  it('pastes below the root under new ids, keeping texts and colors', () => {
    const copy = copyMindMapBranches(TRIP, ['pack', 'book'])!;

    const { diagram, ids } = pasteMindMapBranches(TRIP, copy);

    expect(shape(diagram.root)).toBe('trip(pack book(train) pack-2 book-2(train-2))');
    expect(ids).toEqual(['pack-2', 'book-2', 'train-2']);
    expect(diagram.root.children[2]).toMatchObject({ text: 'Pack', color: 'blue' });
    expect(diagram.root.children.slice(0, 2)).toEqual(TRIP.root.children);
    expect(parseMindMap(serializeMindMap(diagram))).toEqual(diagram);
  });

  it('pastes below a node at a place, again and again', () => {
    const copy = copyMindMapBranches(TRIP, ['pack'])!;

    const once = pasteMindMapBranches(TRIP, copy, 'book', 0);
    const twice = pasteMindMapBranches(once.diagram, copy, 'book', 1);

    expect(shape(twice.diagram.root)).toBe('trip(pack book(pack-2 pack-3 train))');
  });

  it('returns the same map for an unknown parent, a wrong place and an empty copy', () => {
    const copy = copyMindMapBranches(TRIP, ['pack'])!;
    const empty = { ...copy, root: { ...copy.root, children: [] } };

    for (const result of [
      pasteMindMapBranches(TRIP, copy, 'nobody'),
      pasteMindMapBranches(TRIP, copy, 'book', 2),
      pasteMindMapBranches(TRIP, copy, 'book', -1),
      pasteMindMapBranches(TRIP, empty),
    ]) {
      expect(result.diagram).toBe(TRIP);
      expect(result.ids).toEqual([]);
    }
  });

  it('pastes nothing when one of the branches would get too deep', () => {
    const full = chain(MAX_BRANCH_LEVELS);
    const copy = copyMindMapBranches(TRIP, ['pack', 'book'])!;

    // book(train) fits below level 47 at most, pack below level 48.
    expect(pasteMindMapBranches(full, copy, `n${MAX_BRANCH_LEVELS - 1}`).diagram).toBe(full);
    const { diagram } = pasteMindMapBranches(full, copy, `n${MAX_BRANCH_LEVELS - 2}`);
    expect(diagram).not.toBe(full);
    expect(parseMindMap(serializeMindMap(diagram))).toEqual(diagram);
  });

  it('says the new id of each topic', () => {
    const { idOf } = pasteMindMapBranches(TRIP, copyMindMapBranches(TRIP, ['book'])!);
    expect([...idOf]).toEqual([
      ['book', 'book-2'],
      ['train', 'train-2'],
    ]);
  });

  it('does not copy a root whose tree could not be pasted', () => {
    expect(copyMindMapBranches(chain(MAX_BRANCH_LEVELS), ['n0'])).toBeUndefined();
    const copy = copyMindMapBranches(chain(MAX_BRANCH_LEVELS - 1), ['n0'])!;
    expect(parseMindMap(serializeMindMap(copy))).toEqual(copy);
  });
});
