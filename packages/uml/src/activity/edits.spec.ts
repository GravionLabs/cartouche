import { describe, expect, it } from 'vitest';
import {
  type ActivityDiagram,
  activityDiagramKind,
  addActivityFlow,
  addActivityLane,
  addActivityNode,
  changeActivityFlow,
  changeActivityNode,
  clearActivityPositions,
  moveActivityFlow,
  moveActivityLane,
  moveActivityNode,
  parseActivityDiagram,
  removeActivityFlow,
  removeActivityLane,
  removeActivityNode,
  renameActivityLane,
  serializeActivityDiagram,
  setActivityDirection,
  setActivitySpacing,
} from '@gravionlabs/cartouche-uml';

const at = (x: number, y: number) => ({ x, y });

const diagram: ActivityDiagram = {
  ...activityDiagramKind.create('Order'),
  nodes: [
    { id: 'start', type: 'initial', position: at(0, 0) },
    { id: 'check', type: 'action', name: 'Check' },
    { id: 'ok', type: 'decision', name: 'OK?' },
    { id: 'end', type: 'final' },
  ],
  flows: [
    { id: 'begin', from: 'start', to: 'check' },
    { id: 'checked', from: 'check', to: 'ok' },
    { id: 'done', from: 'ok', to: 'end', guard: 'yes' },
  ],
};
const get = (d: ActivityDiagram, id: string) => d.nodes.find((n) => n.id === id);
const flowIds = (d: ActivityDiagram) => d.flows.map((f) => f.id);

describe('edits of an activity diagram', () => {
  it('adds nodes with readable and unique ids', () => {
    let next = addActivityNode(diagram, { name: 'Ärger & Co.' });
    expect(next.nodes.at(-1)).toEqual({ id: 'arger-co', type: 'action', name: 'Ärger & Co.' });
    next = addActivityNode(next, { name: 'Check' });
    expect(next.nodes.at(-1)!.id).toBe('check-2');
    next = addActivityNode(next, { type: 'fork', name: 'no name' });
    expect(next.nodes.at(-1)).toEqual({ id: 'fork', type: 'fork' });
    next = addActivityNode(next, { type: 'fork' });
    expect(next.nodes.at(-1)!.id).toBe('fork-2');
    expect(addActivityNode(diagram, {})).toBe(diagram);
  });

  it('leaves out what the reader would refuse', () => {
    const next = addActivityNode(diagram, {
      name: 'A',
      color: '#nope',
      position: at(NaN, 0),
      description: '',
    });
    expect(next.nodes.at(-1)).toEqual({ id: 'a', type: 'action', name: 'A' });
    expect(changeActivityNode(diagram, 'check', { color: '#nope' })).toBe(diagram);
  });

  it('changes a node', () => {
    const next = changeActivityNode(diagram, 'check', { name: 'Verify', color: 'red' });
    expect(get(next, 'check')).toEqual({
      id: 'check',
      type: 'action',
      name: 'Verify',
      color: 'red',
    });
    expect(changeActivityNode(diagram, 'check', { name: '' })).toBe(diagram);
    expect(changeActivityNode(diagram, 'check', { name: 'Check', type: undefined })).toBe(diagram);
    expect(changeActivityNode(diagram, 'start', { name: 'A' })).toBe(diagram);
    expect(changeActivityNode(diagram, 'end', { type: 'action' })).toBe(diagram);
    expect(changeActivityNode(diagram, 'x', { name: 'A' })).toBe(diagram);
  });

  it('changes the type of a node and keeps the flows that are allowed', () => {
    const initial = changeActivityNode(diagram, 'check', { type: 'initial' });
    expect(get(initial, 'check')).toEqual({ id: 'check', type: 'initial' });
    expect(flowIds(initial)).toEqual(['checked', 'done']);
    const final = changeActivityNode(diagram, 'check', { type: 'final' });
    expect(flowIds(final)).toEqual(['begin', 'done']);
    const fork = changeActivityNode(diagram, 'ok', { type: 'fork' });
    expect(get(fork, 'ok')).toEqual({ id: 'ok', type: 'fork' });
    expect(fork.flows).toBe(diagram.flows);
  });

  it('moves a node', () => {
    expect(get(moveActivityNode(diagram, 'start', at(1.4, 2)), 'start')!.position).toEqual(
      at(1, 2),
    );
    const placed = moveActivityNode(diagram, 'end', at(1, 1), new Map([['end', at(10, 10)]]));
    expect(get(placed, 'end')!.position).toEqual(at(11, 11));
    expect(moveActivityNode(diagram, 'end', at(1, 1))).toBe(diagram);
    expect(moveActivityNode(diagram, 'start', at(0, 0))).toBe(diagram);
    expect(moveActivityNode(diagram, 'start', at(Infinity, 0))).toBe(diagram);
    expect(moveActivityNode(diagram, 'x', at(1, 1))).toBe(diagram);
  });

  it('removes a node with its flows', () => {
    const next = removeActivityNode(diagram, 'check');
    expect(next.nodes.map((n) => n.id)).toEqual(['start', 'ok', 'end']);
    expect(flowIds(next)).toEqual(['done']);
    expect(removeActivityNode(diagram, 'x')).toBe(diagram);
  });

  it('adds, changes, moves and removes flows', () => {
    const added = addActivityFlow(diagram, { from: 'ok', to: 'check', guard: '' });
    expect(added.flows.at(-1)).toEqual({ id: 'ok-check', from: 'ok', to: 'check' });
    expect(addActivityFlow(added, { from: 'ok', to: 'check' }).flows.at(-1)!.id).toBe('ok-check-2');
    for (const [from, to] of [
      ['x', 'check'],
      ['check', 'x'],
      ['end', 'check'],
      ['check', 'start'],
    ] as const) {
      expect(addActivityFlow(diagram, { from, to })).toBe(diagram);
      expect(changeActivityFlow(diagram, 'done', { from, to })).toBe(diagram);
    }
    expect(changeActivityFlow(diagram, 'done', { guard: 'no' }).flows[2]!.guard).toBe('no');
    expect(changeActivityFlow(diagram, 'done', { to: undefined })).toBe(diagram);
    expect(changeActivityFlow(diagram, 'x', { guard: 'no' })).toBe(diagram);
    expect(moveActivityFlow(diagram, 'done', 0).flows[0]!.id).toBe('done');
    expect(moveActivityFlow(diagram, 'done', 3)).toBe(diagram);
    expect(removeActivityFlow(diagram, 'done').flows).toHaveLength(2);
    expect(removeActivityFlow(diagram, 'x')).toBe(diagram);
  });

  it('clears positions and sets direction and spacing', () => {
    const cleared = clearActivityPositions(diagram);
    expect(cleared.nodes.some((n) => n.position)).toBe(false);
    expect(clearActivityPositions(cleared)).toBe(cleared);
    const set = setActivitySpacing(setActivityDirection(diagram, 'left-right'), 'compact');
    expect(set).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setActivityDirection(set, 'left-right')).toBe(set);
    expect(setActivitySpacing(diagram, undefined)).toBe(diagram);
  });
});

describe('the id of an added element in a diagram with lanes', () => {
  const laned: ActivityDiagram = {
    ...parseActivityDiagram(
      'kind: activity-diagram\nversion: 1\nname: A\nlanes: [{id: sales, name: Sales}]\n' +
        'nodes: [{id: a, name: A, lane: gone}]',
    ),
  };

  it.each(['Sales', 'Gone'])('is not one a lane has or a node names: %s', (name) => {
    const next = addActivityNode(laned, { name });
    expect(next.nodes.at(-1)!.id).toBe(`${name.toLowerCase()}-2`);
    expect(() => parseActivityDiagram(serializeActivityDiagram(next))).not.toThrow();
  });
});

describe('edits of the lanes of an activity diagram', () => {
  const laned = addActivityLane(addActivityLane(diagram, 'Sales'), 'Warehouse');
  const assigned = changeActivityNode(laned, 'check', { lane: 'sales' });
  const reread = (d: ActivityDiagram) => parseActivityDiagram(serializeActivityDiagram(d));
  const laneIds = (d: ActivityDiagram) => d.lanes?.map((l) => l.id);

  it('adds lanes as the last, under ids nothing has or refers to', () => {
    expect(laned.lanes).toEqual([
      { id: 'sales', name: 'Sales' },
      { id: 'warehouse', name: 'Warehouse' },
    ]);
    // A lane, a node, a flow and the lane a node only refers to.
    const taken = { ...laned, nodes: [...laned.nodes, { ...laned.nodes[1]!, lane: 'gone' }] };
    for (const name of ['Sales', 'Check', 'Done', 'Gone']) {
      expect(laneIds(addActivityLane(taken, name))!.at(-1)).toBe(`${name.toLowerCase()}-2`);
    }
    expect(laneIds(addActivityLane(diagram, '!'))).toEqual(['lane']);
    expect(addActivityLane(diagram, '')).toBe(diagram);
    expect(reread(laned)).toStrictEqual(laned);
  });

  it('renames a lane and keeps its id', () => {
    const next = renameActivityLane(laned, 'sales', 'Shop');
    expect(next.lanes![0]).toEqual({ id: 'sales', name: 'Shop' });
    expect(next.lanes![1]).toBe(laned.lanes![1]);
    expect(renameActivityLane(laned, 'sales', '')).toBe(laned);
    expect(renameActivityLane(laned, 'sales', 'Sales')).toBe(laned);
    expect(renameActivityLane(laned, 'x', 'Shop')).toBe(laned);
    expect(renameActivityLane(diagram, 'sales', 'Shop')).toBe(diagram);
  });

  it('moves a lane to another place', () => {
    expect(laneIds(moveActivityLane(laned, 'warehouse', 0))).toEqual(['warehouse', 'sales']);
    for (const to of [0, -1, 2, 0.5]) expect(moveActivityLane(laned, 'sales', to)).toBe(laned);
    expect(moveActivityLane(laned, 'x', 0)).toBe(laned);
    expect(moveActivityLane(diagram, 'sales', 0)).toBe(diagram);
  });

  it('removes a lane and keeps its nodes and flows', () => {
    const next = removeActivityLane(assigned, 'sales');
    expect(laneIds(next)).toEqual(['warehouse']);
    expect(next.nodes).toStrictEqual(diagram.nodes);
    expect(next.flows).toBe(assigned.flows);
    const none = removeActivityLane(next, 'warehouse');
    expect(none).toStrictEqual(diagram);
    expect(none).not.toHaveProperty('lanes');
    expect(removeActivityLane(assigned, 'x')).toBe(assigned);
    expect(removeActivityLane(diagram, 'sales')).toBe(diagram);
  });

  it('sets and unsets the lane of a node', () => {
    expect(get(assigned, 'check')!.lane).toBe('sales');
    expect(reread(assigned)).toStrictEqual(assigned);
    expect(changeActivityNode(assigned, 'check', { lane: 'sales' })).toBe(assigned);
    for (const lane of [undefined, '']) {
      const unset = changeActivityNode(assigned, 'check', { lane });
      expect(get(unset, 'check')).not.toHaveProperty('lane');
    }
    expect(changeActivityNode(laned, 'check', { lane: undefined })).toBe(laned);
  });

  it('sets no lane that does not exist', () => {
    expect(changeActivityNode(assigned, 'check', { lane: 'x' })).toBe(assigned);
    expect(changeActivityNode(diagram, 'check', { lane: 'sales' })).toBe(diagram);
    const renamed = changeActivityNode(assigned, 'check', { lane: 'x', name: 'Verify' });
    expect(get(renamed, 'check')).toMatchObject({ name: 'Verify', lane: 'sales' });
    expect(addActivityNode(laned, { name: 'A', lane: 'x' }).nodes.at(-1)).not.toHaveProperty(
      'lane',
    );
    expect(addActivityNode(laned, { name: 'A', lane: 'sales' }).nodes.at(-1)!.lane).toBe('sales');
  });
});
