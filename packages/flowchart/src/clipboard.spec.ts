import {
  copyFlowchartNodes,
  parseFlowchart,
  pasteFlowchartNodes,
  serializeFlowchart,
  validateFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { order } from './testing-diagrams-order';
import { boxes } from './testing-layout';

describe('copying a part of a flowchart', () => {
  it('takes a group with what it holds and the lines among the copied nodes', () => {
    const copy = copyFlowchartNodes(order, ['warehouse'], boxes)!;
    expect(copy.nodes.map((n) => n.id)).toEqual(['warehouse', 'shelf', 'pack', 'stock']);
    expect(copy.lines.map((l) => l.id)).toEqual(['books']);
    expect(parseFlowchart(serializeFlowchart(copy))).toEqual(copy);
    expect(copyFlowchartNodes(order, ['nothing'], boxes)).toBeUndefined();
  });

  it('pastes under new ids, the lines joining the copies', () => {
    const copy = copyFlowchartNodes(order, ['warehouse'], boxes)!;
    const { diagram, ids, idOf } = pasteFlowchartNodes(order, copy, boxes);
    expect(ids).toEqual([
      'warehouse-2',
      'shelf-2',
      'pack-the-goods',
      'stock-2',
      'pack-the-goods-stock',
    ]);
    expect(idOf.get('pack')).toBe('pack-the-goods');
    expect(idOf.get('books')).toBe('pack-the-goods-stock');
    expect(diagram.nodes.slice(0, order.nodes.length)).toEqual(order.nodes);
    expect(diagram.nodes.find((n) => n.id === 'pack-the-goods')!.parent).toBe('shelf-2');
    expect(diagram.lines.at(-1)).toMatchObject({
      from: 'pack-the-goods',
      to: 'stock-2',
      style: 'dotted',
      arrow: 'both',
    });
    expect(validateFlowchart(diagram).filter((f) => f.severity === 'error')).toEqual([]);
    expect(parseFlowchart(serializeFlowchart(diagram))).toStrictEqual(diagram);
  });

  it('puts the copy of a node into the group of its original', () => {
    const { diagram, ids } = pasteFlowchartNodes(
      order,
      copyFlowchartNodes(order, ['stock'], boxes)!,
      boxes,
    );
    expect(diagram.nodes.find((n) => n.id === ids[0])!.parent).toBe('warehouse');
  });

  it('pastes nothing of an empty copy', () => {
    const empty = { ...order, nodes: [], lines: [] };
    expect(pasteFlowchartNodes(order, empty, boxes)).toEqual({
      diagram: order,
      ids: [],
      idOf: new Map(),
    });
  });
});
