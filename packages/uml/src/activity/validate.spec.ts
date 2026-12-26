import { describe, expect, it } from 'vitest';
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  type ActivityDiagram,
  activityDiagramKind,
  type ActivityFlow,
  type ActivityNode,
  type ActivityNodeType,
  validateActivityDiagram,
} from '@gravionlabs/cartouche-uml';

const node = (id: string, type: ActivityNodeType = 'action'): ActivityNode => ({
  id,
  type,
  ...(type === 'action' ? { name: id.toUpperCase() } : {}),
});
const go = (from: string, to: string, guard?: string, id = `${from}-${to}`): ActivityFlow => ({
  id,
  from,
  to,
  ...(guard ? { guard } : {}),
});

const diagram = (nodes: ActivityNode[], flows: ActivityFlow[] = []): ActivityDiagram => ({
  ...activityDiagramKind.create('A'),
  nodes,
  flows,
});

/** What the tests compare: everything but the message. */
const found = (nodes: ActivityNode[], flows: ActivityFlow[] = []) =>
  validateActivityDiagram(diagram(nodes, flows)).map(
    ({ severity, code, elementId, path }) =>
      `${severity} ${code} ${elementId ?? '-'} ${formatPath(path)}`,
  );

const start = node('s', 'initial');
const end = node('e', 'final');

describe('validateActivityDiagram', () => {
  it('finds nothing in an empty or a complete diagram', () => {
    expect(found([])).toEqual([]);
    expect(
      found(
        [
          start,
          node('d', 'decision'),
          node('a'),
          node('f', 'fork'),
          node('b'),
          node('j', 'fork'),
          end,
        ],
        [
          go('s', 'd'),
          go('d', 'a', 'no'),
          go('a', 'd'),
          go('d', 'f'),
          go('f', 'b'),
          go('f', 'j'),
          go('b', 'j'),
          go('j', 'e'),
        ],
      ),
    ).toEqual([]);
  });

  it('is what the kind reports', () => {
    const wrong = diagram([node('a')]);
    expect(activityDiagramKind.validate(wrong)).toEqual(validateActivityDiagram(wrong));
  });

  it('finds nodes in unknown lanes and outside all lanes', () => {
    const lanes = [{ id: 'l', name: 'L' }];
    const nodes = [{ ...start, lane: 'l' }, { ...node('a'), lane: 'gone' }, end];
    const flows = [go('s', 'a'), go('a', 'e')];
    expect(
      validateActivityDiagram({ ...diagram(nodes, flows), lanes }).map(
        ({ severity, code, elementId, path }) =>
          `${severity} ${code} ${elementId} ${formatPath(path)}`,
      ),
    ).toEqual(['error unknown-lane a nodes[1].lane', 'warning node-outside-lanes e nodes[2]']);
  });

  it('says nothing of lanes without them, but of a lane that a node names', () => {
    expect(found([start, end], [go('s', 'e')])).toEqual([]);
    expect(found([start, { ...end, lane: 'l' }], [go('s', 'e')])).toEqual([
      'error unknown-lane e nodes[1].lane',
    ]);
  });

  it('finds flows from and to unknown nodes', () => {
    expect(found([start, end], [go('s', 'x'), go('y', 'e')])).toEqual([
      'error unknown-node s-x flows[0].to',
      'error unknown-node y-e flows[1].from',
      'warning unreachable-node e nodes[1]',
    ]);
  });

  it('finds flows into an initial and out of a final node', () => {
    expect(found([start, node('a'), end], [go('s', 'a'), go('a', 's'), go('e', 'a')])).toEqual([
      'error flow-into-initial a-s flows[1].to',
      'error flow-out-of-final e-a flows[2].from',
      'warning unreachable-node e nodes[2]',
    ]);
  });

  it('finds nodes that no path from an initial node reaches', () => {
    expect(
      found([start, end, node('a'), node('b')], [go('s', 'e'), go('a', 'b'), go('b', 'a')]),
    ).toEqual(['warning unreachable-node a nodes[2]', 'warning unreachable-node b nodes[3]']);
  });

  it('says nothing of unreached nodes without an initial node', () => {
    expect(found([node('a'), end], [go('a', 'e')])).toEqual([
      'warning missing-initial-node - nodes',
    ]);
  });

  it('finds actions and decisions that nothing leaves', () => {
    expect(
      found(
        [start, node('f', 'fork'), node('a'), node('d', 'decision')],
        [go('s', 'f'), go('f', 'a'), go('f', 'd')],
      ),
    ).toEqual(['warning no-outgoing-flow a nodes[2]', 'warning no-outgoing-flow d nodes[3]']);
  });

  it('finds more than one flow out of an action or an initial node', () => {
    expect(
      found(
        [start, node('a'), end],
        [go('s', 'a'), go('s', 'e'), go('a', 'e'), go('a', 'e', 'x', 'other')],
      ),
    ).toEqual([
      'warning multiple-outgoing-flows s nodes[0]',
      'warning multiple-outgoing-flows a nodes[1]',
    ]);
  });

  it('finds missing and repeated guards of a decision', () => {
    const nodes = [start, node('d', 'decision'), node('a'), node('b'), end];
    const rest = [go('s', 'd'), go('a', 'e'), go('b', 'e')];
    expect(found(nodes, [...rest, go('d', 'a'), go('d', 'b'), go('d', 'e')])).toEqual([
      'warning missing-guard d nodes[1]',
    ]);
    expect(found(nodes, [...rest, go('d', 'a', 'x'), go('d', 'b', 'x'), go('d', 'e')])).toEqual([
      'warning duplicate-guard d-b flows[4].guard',
    ]);
  });

  it('finds guards after a fork', () => {
    expect(
      found(
        [start, node('f', 'fork'), end, node('e2', 'final')],
        [go('s', 'f'), go('f', 'e', 'x'), go('f', 'e2')],
      ),
    ).toEqual(['warning guard-after-fork f-e flows[1].guard']);
  });

  it('finds decisions and forks with one flow in and one out', () => {
    expect(
      found(
        [start, node('d', 'decision'), node('f', 'fork'), end],
        [go('s', 'd'), go('d', 'f'), go('f', 'e')],
      ),
    ).toEqual(['warning needless-node d nodes[1]', 'warning needless-node f nodes[2]']);
  });

  it('finds flows between the same nodes with the same guard', () => {
    const nodes = [start, node('f', 'fork'), end];
    expect(found(nodes, [go('s', 'f'), go('f', 'e'), go('f', 'e', undefined, 'again')])).toEqual([
      'warning duplicate-flow again flows[2]',
    ]);
    expect(
      found(
        [start, node('d', 'decision'), end],
        [go('s', 'd'), go('d', 'e', 'x'), go('d', 'e', 'y', 'other')],
      ),
    ).toEqual([]);
  });
});
