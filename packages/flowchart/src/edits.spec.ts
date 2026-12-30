import {
  addFlowchartLine,
  addFlowchartNode,
  alignFlowchartNodes,
  allowedFlowchartParents,
  changeFlowchartLine,
  changeFlowchartNode,
  clearFlowchartPositions,
  distributeFlowchartNodes,
  type Flowchart,
  groupFlowchartNodes,
  moveFlowchartLine,
  moveFlowchartNode,
  parseFlowchart,
  removeFlowchartLine,
  removeFlowchartNode,
  serializeFlowchart,
  setFlowchartDirection,
  setFlowchartParent,
  setFlowchartSpacing,
  ungroupFlowchartNodes,
} from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { order } from './testing-diagrams-order';
import { boxes } from './testing-layout';

const node = (d: Flowchart, id: string) => d.nodes.find((n) => n.id === id);
const line = (d: Flowchart, id: string) => d.lines.find((l) => l.id === id);
const readsBack = (d: Flowchart) => expect(parseFlowchart(serializeFlowchart(d))).toStrictEqual(d);

describe('edits of nodes and groups', () => {
  it('adds under a readable id that nothing has', () => {
    const next = addFlowchartNode(order, { text: 'Stock', shape: 'process' });
    expect(next.nodes.at(-1)).toStrictEqual({ id: 'stock-2', type: 'node', text: 'Stock' });
    expect(addFlowchartNode(order, { text: '?' }).nodes.at(-1)!.id).toBe('node');
    readsBack(next);
  });

  it('adds into a group, a group without a shape, and takes the position of the holder', () => {
    const withGroup = addFlowchartNode(order, {
      type: 'group',
      shape: 'circle',
      text: 'Box',
      position: { x: 1.4, y: 2.6 },
    });
    expect(node(withGroup, 'box')).toStrictEqual({
      id: 'box',
      type: 'group',
      text: 'Box',
      position: { x: 1, y: 3 },
    });
    const filled = addFlowchartNode(withGroup, { text: 'In', parent: 'box' });
    expect(node(filled, 'box')!.position).toBeUndefined();
    readsBack(filled);
  });

  it('adds nothing without a text or with a parent that is no group', () => {
    expect(addFlowchartNode(order, { text: '' })).toBe(order);
    expect(addFlowchartNode(order, { text: 'A', parent: 'start' })).toBe(order);
    expect(addFlowchartNode(order, { text: 'A', parent: 'nowhere' })).toBe(order);
  });

  it('changes fields, keeping the id and a text', () => {
    const next = changeFlowchartNode(order, 'check', {
      text: 'Available?',
      shape: 'process',
      color: 'red',
    });
    expect(node(next, 'check')).toStrictEqual({
      id: 'check',
      type: 'node',
      text: 'Available?',
      color: 'red',
      position: { x: 0, y: 120 },
    });
    expect(changeFlowchartNode(order, 'check', { text: '' })).toBe(order);
    expect(changeFlowchartNode(order, 'nothing', { text: 'x' })).toBe(order);
    readsBack(next);
  });

  it('turns a node into a group without shape, and keeps a group that holds something', () => {
    expect(node(changeFlowchartNode(order, 'start', { type: 'group' }), 'start')).toStrictEqual({
      id: 'start',
      type: 'group',
      text: 'Order received',
      position: { x: 0, y: 0 },
    });
    expect(changeFlowchartNode(order, 'shelf', { type: 'node' })).toBe(order);
  });

  it('drops the lines into a node that becomes the group they lie in', () => {
    const mistaken = parseFlowchart(`kind: flowchart
version: 1
name: A
nodes:
  - { id: a, text: A }
  - { id: b, text: B, parent: a }
lines:
  - { id: l, from: a, to: b }
`);
    const next = changeFlowchartNode(mistaken, 'a', { type: 'group' });
    expect(next.lines).toEqual([]);
    readsBack(next);
  });

  it('moves a group with all that lies in it', () => {
    const next = moveFlowchartNode(order, 'warehouse', { x: 10, y: -5 });
    expect(node(next, 'pack')!.position).toEqual({ x: 10, y: 275 });
    expect(node(next, 'stock')!.position).toEqual({ x: 250, y: 275 });
    expect(node(next, 'warehouse')!.position).toBeUndefined();
    expect(node(next, 'start')).toBe(node(order, 'start'));
    expect(moveFlowchartNode(order, 'pack', { x: 0.2, y: 0 })).toBe(order);
    readsBack(next);
  });

  it('puts into a group and out of it', () => {
    const inside = setFlowchartParent(order, 'reorder', 'warehouse');
    expect(node(inside, 'reorder')).toMatchObject({ parent: 'warehouse', position: { x: 240 } });
    const out = setFlowchartParent(inside, 'reorder', undefined);
    expect(out).toStrictEqual(order);
    readsBack(inside);
  });

  it('refuses a parent inside the node, or one that a line would then lead into', () => {
    expect(setFlowchartParent(order, 'warehouse', 'shelf')).toBe(order);
    expect(setFlowchartParent(order, 'start', 'check')).toBe(order);
    const toGroup = addFlowchartLine(order, { from: 'reorder', to: 'warehouse' });
    expect(setFlowchartParent(toGroup, 'reorder', 'warehouse')).toBe(toGroup);
    // Also a group further out than the new parent counts.
    expect(setFlowchartParent(toGroup, 'reorder', 'shelf')).toBe(toGroup);
    expect(allowedFlowchartParents(toGroup, 'reorder')).toEqual([]);
    expect(allowedFlowchartParents(toGroup, 'start').map((n) => n.id)).toEqual([
      'warehouse',
      'shelf',
    ]);
  });

  it('groups nodes in the innermost group they share', () => {
    const next = groupFlowchartNodes(order, ['pack', 'stock'], { text: 'Goods', color: 'blue' });
    expect(next.nodes.at(-1)).toStrictEqual({
      id: 'goods',
      type: 'group',
      text: 'Goods',
      color: 'blue',
      parent: 'warehouse',
    });
    expect([node(next, 'pack')!.parent, node(next, 'stock')!.parent]).toEqual(['goods', 'goods']);
    readsBack(next);
    const outside = groupFlowchartNodes(order, ['start', 'pack'], { text: 'Both' });
    expect(node(outside, 'both')!.parent).toBeUndefined();
    expect(node(outside, 'pack')!.parent).toBe('both');
    readsBack(outside);
  });

  it('groups a group with what lies in it, and nothing without nodes or text', () => {
    const next = groupFlowchartNodes(order, ['warehouse', 'pack'], { text: 'All' });
    expect(node(next, 'warehouse')!.parent).toBe('all');
    expect(node(next, 'pack')!.parent).toBe('shelf');
    expect(groupFlowchartNodes(order, [], { text: 'All' })).toBe(order);
    expect(groupFlowchartNodes(order, ['nothing'], { text: 'All' })).toBe(order);
    expect(groupFlowchartNodes(order, ['pack'], { text: '' })).toBe(order);
  });

  it('takes a group apart, moving what lies in it out, and only a group', () => {
    const next = ungroupFlowchartNodes(order, 'shelf');
    expect(node(next, 'shelf')).toBeUndefined();
    expect(node(next, 'pack')!.parent).toBe('warehouse');
    expect(ungroupFlowchartNodes(order, 'pack')).toBe(order);
    readsBack(next);
  });

  it('removes a node with its lines', () => {
    const next = removeFlowchartNode(order, 'pack');
    expect(next.lines.map((l) => l.id)).toEqual(['received', 'missing']);
    expect(removeFlowchartNode(order, 'nothing')).toBe(order);
    readsBack(next);
  });

  it('aligns, distributes and clears positions', () => {
    const aligned = alignFlowchartNodes(order, ['start', 'reorder'], 'left', boxes);
    expect(node(aligned, 'reorder')!.position).toEqual({ x: 0, y: 120 });
    const spread = distributeFlowchartNodes(order, ['start', 'check', 'reorder'], 'down', boxes);
    expect(spread).not.toBe(order);
    readsBack(spread);
    expect(alignFlowchartNodes(order, ['start', 'pack'], 'left', boxes)).toBe(order);
    const cleared = clearFlowchartPositions(order);
    expect(cleared.nodes.some((n) => n.position)).toBe(false);
    expect(clearFlowchartPositions(cleared)).toBe(cleared);
  });

  it('sets and unsets direction and spacing', () => {
    const next = setFlowchartSpacing(setFlowchartDirection(order, 'left-right'), 'compact');
    expect(next).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    readsBack(next);
    expect(setFlowchartSpacing(setFlowchartDirection(next, undefined), undefined)).toStrictEqual(
      order,
    );
  });
});

describe('edits of lines', () => {
  it('adds a line, also to a group and to the node itself', () => {
    const next = addFlowchartLine(order, { from: 'reorder', to: 'warehouse', text: '' });
    expect(next.lines.at(-1)).toStrictEqual({
      id: 'reorder-warehouse',
      from: 'reorder',
      to: 'warehouse',
    });
    expect(addFlowchartLine(order, { from: 'check', to: 'check' }).lines).toHaveLength(5);
    readsBack(next);
  });

  it('adds none to what is not there, or between a group and its inside', () => {
    expect(addFlowchartLine(order, { from: 'start', to: 'nowhere' })).toBe(order);
    expect(addFlowchartLine(order, { from: 'warehouse', to: 'pack' })).toBe(order);
    expect(addFlowchartLine(order, { from: 'pack', to: 'warehouse' })).toBe(order);
  });

  it('changes a line', () => {
    const next = changeFlowchartLine(order, 'books', {
      to: 'reorder',
      style: 'thick',
      arrow: undefined,
      text: 'x',
    });
    expect(line(next, 'books')).toStrictEqual({
      id: 'books',
      from: 'pack',
      to: 'reorder',
      style: 'thick',
      text: 'x',
    });
    expect(changeFlowchartLine(order, 'books', { to: 'nowhere' })).toBe(order);
    expect(changeFlowchartLine(order, 'books', { to: 'shelf' })).toBe(order);
    expect(changeFlowchartLine(order, 'books', { from: '' })).toBe(order);
    readsBack(next);
  });

  it('moves and removes lines', () => {
    expect(moveFlowchartLine(order, 'books', 0).lines.map((l) => l.id)).toEqual([
      'books',
      'received',
      'available',
      'missing',
    ]);
    expect(moveFlowchartLine(order, 'books', 4)).toBe(order);
    expect(removeFlowchartLine(order, 'books').lines).toHaveLength(3);
    expect(removeFlowchartLine(order, 'nothing')).toBe(order);
  });
});

describe('addFlowchartNode and annotations', () => {
  it('gives a new element no id that a note or frame has or names', () => {
    const model = parseFlowchart(
      'kind: flowchart\nversion: 1\nname: A\nannotations:\n  - {id: note, type: note, text: T, to: note-2}\n',
    );

    expect(addFlowchartNode(model, { text: 'note' }).nodes.map(({ id }) => id)).toEqual(['note-3']);
  });
});
