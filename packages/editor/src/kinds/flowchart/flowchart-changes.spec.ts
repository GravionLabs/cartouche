import { type Flowchart, layoutFlowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import {
  addNewNode,
  changeLineText,
  connect,
  moveLineEnd,
  removeElements,
  renameNode,
  addNextNode,
} from './flowchart-changes';

const flowchart: Flowchart = parseFlowchart(`kind: flowchart
version: 1
name: Order
nodes:
  - id: check
    shape: decision
    text: In stock?
  - id: pack
    text: Pack
lines:
  - id: yes
    from: check
    to: pack
    text: yes
`);

describe('the changes of a flowchart', () => {
  it('adds a node of a shape with a text no node has', () => {
    const once = addNewNode(flowchart, 'decision');
    const twice = addNewNode(once.diagram, 'decision');

    expect(twice.diagram.nodes.slice(2)).toMatchObject([
      { shape: 'decision', text: 'Decision' },
      { shape: 'decision', text: 'Decision 2' },
    ]);
    expect(addNewNode(flowchart).diagram.nodes.at(-1)).not.toHaveProperty('shape');
  });

  it('adds nothing into a node that is no group', () => {
    expect(addNewNode(flowchart, 'process', 'pack')).toEqual({ diagram: flowchart });
  });

  it('keeps the text of a node for an empty one', () => {
    expect(renameNode(flowchart, 'pack', '  ')).toBe(flowchart);
    expect(renameNode(flowchart, 'pack', ' Send ').nodes[1]?.text).toBe('Send');
  });

  it('removes the lines of a removed node, and a line by itself', () => {
    expect(removeElements(flowchart, ['pack']).lines).toEqual([]);
    expect(removeElements(flowchart, ['yes']).nodes).toHaveLength(2);
    expect(removeElements(flowchart, ['unknown'])).toBe(flowchart);
  });

  it('draws a line, refuses one to an unknown node and moves an end', () => {
    const added = connect(flowchart, { sourceId: 'pack', targetId: 'check' });

    expect(added.diagram.lines.at(-1)).toMatchObject({ id: added.id, from: 'pack', to: 'check' });
    expect(connect(flowchart, { sourceId: 'pack', targetId: 'gone' })).toEqual({
      diagram: flowchart,
    });
    const moved = moveLineEnd(flowchart, { id: 'yes', sourceId: 'pack', targetId: 'pack' });
    expect(moved.lines[0]).toMatchObject({ from: 'pack', to: 'pack' });
  });

  it('sets and removes the text of a line, and keeps it when it is the same', () => {
    expect(changeLineText(flowchart, 'yes', 'yes')).toBe(flowchart);
    expect(changeLineText(flowchart, 'yes', ' sure ').lines[0]?.text).toBe('sure');
    expect(changeLineText(flowchart, 'yes', '').lines[0]).not.toHaveProperty('text');
    expect(changeLineText(flowchart, 'gone', 'x')).toBe(flowchart);
  });
});

describe('the node added where a line was let go', () => {
  const grouped = parseFlowchart(`kind: flowchart
version: 1
name: Next
nodes:
  - { id: check, text: Process, position: { x: 0, y: 0 } }
  - { id: team, type: group, text: Team }
  - { id: ship, text: Ship, parent: team, position: { x: 300, y: 80 } }
`);

  it('has its middle there, a text of its own, and moves no other node', () => {
    const { diagram: next, id } = addNextNode(grouped, {
      sourceId: 'team',
      shape: 'process',
      at: { x: 700, y: 500 },
    });
    const before = layoutFlowchart(grouped).elements;
    const after = layoutFlowchart(next).elements;
    const { x, y, width, height } = after.get(id!)!;

    expect([Math.round(x + width / 2), Math.round(y + height / 2)]).toEqual([700, 500]);
    expect(next.nodes.at(-1)).toMatchObject({ id, text: 'Process 2' });
    expect(next.lines).toMatchObject([{ from: 'team', to: id }]);
    for (const node of grouped.nodes) expect(after.get(node.id)).toEqual(before.get(node.id));
  });

  it.each(['gone', 'check'])('adds nothing for a line from %s onto a group', (sourceId) => {
    const { x, y } = layoutFlowchart(grouped).elements.get('team')!;
    const next = addNextNode(grouped, { sourceId, shape: 'process', at: { x: x + 1, y: y + 1 } });

    expect(next).toEqual({ diagram: grouped });
  });
});
