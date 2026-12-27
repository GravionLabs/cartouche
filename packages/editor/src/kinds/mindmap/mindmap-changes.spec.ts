import {
  layoutMindMap,
  MAX_BRANCH_LEVELS,
  type MindMap,
  type MindMapNode,
  mindMapKind,
  parseMindMap,
} from '@gravionlabs/cartouche-mindmap';
import {
  addTopicBelow,
  addTopicBeside,
  draggedTopic,
  type Move,
  moveOf,
  removeTopics,
  renameTopic,
  shiftTopic,
} from './mindmap-changes';

const MAP = parseMindMap(`kind: mindmap
version: 1
name: Release
root:
  id: release
  text: Release
  children:
    - id: topic
      text: Docs
`);

describe('mind map changes', () => {
  it('gives the id of an added node, also where the usual one is taken', () => {
    const below = addTopicBelow(MAP, 'topic');
    expect(below.id).toBe('topic-2');
    expect(addTopicBeside(MAP, 'topic').id).toBe('topic-2');
  });

  it('adds nothing beside the root, to an unknown node or below the deepest one', () => {
    expect(addTopicBeside(MAP, 'release')).toEqual({ diagram: MAP });
    expect(addTopicBelow(MAP, 'nothing')).toEqual({ diagram: MAP });

    let diagram = mindMapKind.create('Deep');
    let at = 'root';
    for (let level = 0; level < MAX_BRANCH_LEVELS; level++) {
      const next = addTopicBelow(diagram, at);
      [diagram, at] = [next.diagram, next.id!];
    }
    expect(addTopicBelow(diagram, at)).toEqual({ diagram });
  });

  it('takes a typed text only when it says something else', () => {
    expect(renameTopic(MAP, 'topic', ' Manual ').root.children[0]!.text).toBe('Manual');
    for (const typed of ['Docs', '', '  \n ']) expect(renameTopic(MAP, 'topic', typed)).toBe(MAP);
    expect(renameTopic(MAP, 'nothing', 'Manual')).toBe(MAP);
  });

  it('removes branches, but never the root', () => {
    expect(removeTopics(MAP, ['release'])).toBe(MAP);
    expect(removeTopics(MAP, ['release', 'topic']).root.children).toEqual([]);
  });

  // a and b are on the right, c and d on the left.
  const FOUR = parseMindMap(`kind: mindmap
version: 1
name: Four
root:
  id: r
  text: R
  children:
    - id: a
      text: A
    - id: b
      text: B
    - id: c
      text: C
    - id: d
      text: D
`);
  const places = (map: MindMap) => layoutMindMap(map).elements;
  const shape = ({ id, children }: MindMapNode): string =>
    children.length > 0 ? `${id}(${children.map(shape).join(' ')})` : id;
  const shifted = (map: MindMap, id: string, move: Move) =>
    shape(shiftTopic(map, places(map), id, move).root);

  it.each([
    ['up', 'b', 'r(b a c d)'],
    ['down', 'b', 'r(a c b d)'],
    ['in', 'b', 'r(a(b) c d)'],
    ['in', 'd', 'r(a b c(d))'],
  ] as const)('moves %s from %s', (move, id, after) => {
    expect(shifted(FOUR, id, move)).toBe(after);
  });

  it('moves a level out to right after the parent', () => {
    const inside = shiftTopic(FOUR, places(FOUR), 'b', 'in');
    expect(shifted(inside, 'b', 'out')).toBe('r(a b c d)');
  });

  it('changes nothing where there is no such move', () => {
    for (const [id, move] of [
      ['a', 'up'],
      ['d', 'down'],
      ['a', 'in'],
      // The first of its side: `b` is above it in the file, but across the map.
      ['c', 'in'],
      ['a', 'out'],
      ['r', 'up'],
    ] as const) {
      expect(shiftTopic(FOUR, places(FOUR), id, move), `${id} ${move}`).toBe(FOUR);
    }
  });

  it('takes the arrow towards the central topic as out, on both sides', () => {
    const of = (id: string, direction: 'ArrowLeft' | 'ArrowRight') =>
      moveOf(FOUR, places(FOUR), id, direction);
    expect([of('a', 'ArrowLeft'), of('a', 'ArrowRight')]).toEqual(['out', 'in']);
    expect([of('c', 'ArrowLeft'), of('c', 'ArrowRight')]).toEqual(['in', 'out']);
    expect(moveOf(FOUR, places(FOUR), 'a', 'ArrowUp')).toBe('up');
    expect(moveOf(FOUR, places(FOUR), 'a', 'ArrowDown')).toBe('down');
  });

  it('drags one branch: what lies in another of the chosen goes along', () => {
    const inside = shiftTopic(FOUR, places(FOUR), 'b', 'in');
    expect(draggedTopic(inside, ['b', 'a'])).toBe('a');
    expect(draggedTopic(inside, ['b'])).toBe('b');
    expect(draggedTopic(inside, ['b', 'c'])).toBeUndefined();
  });
});
