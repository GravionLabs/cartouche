import { type Flowchart, parseFlowchart } from '@gravionlabs/cartouche-flowchart';
import {
  addNewNode,
  changeLineText,
  connect,
  moveLineEnd,
  removeElements,
  renameNode,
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
