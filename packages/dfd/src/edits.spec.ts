import { parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';
import {
  addDataFlow,
  addDataFlowElement,
  alignDataFlowElements,
  allowedDataFlowParents,
  changeDataFlow,
  changeDataFlowElement,
  clearDataFlowPositions,
  distributeDataFlowElements,
  moveDataFlowElement,
  removeDataFlow,
  removeDataFlowElement,
  setDataFlowDirection,
  setDataFlowParent,
  setDataFlowSpacing,
} from './edits';
import type { DataFlowDiagram } from './model';
import { shop } from './testing-diagrams-shop';
import { boxes } from './testing-layout';

const element = (d: DataFlowDiagram, id: string) => d.elements.find((e) => e.id === id)!;
const flow = (d: DataFlowDiagram, id: string) => d.flows.find((f) => f.id === id)!;

describe('adding to a data flow diagram', () => {
  it('adds a process as the last element under a readable id that is free', () => {
    const next = addDataFlowElement(shop, { name: 'Orders' });
    expect(next.elements.at(-1)).toEqual({ id: 'orders-2', type: 'process', name: 'Orders' });
  });

  it('adds into a boundary, which loses its position', () => {
    const empty = addDataFlowElement(shop, {
      type: 'boundary',
      name: 'DMZ',
      position: { x: 1, y: 2 },
    });
    const next = addDataFlowElement(empty, { type: 'store', name: 'Cache', parent: 'dmz' });
    expect(element(next, 'cache').parent).toBe('dmz');
    expect(element(next, 'dmz').position).toBeUndefined();
  });

  it('adds nothing without a name or with a parent that is no boundary', () => {
    expect(addDataFlowElement(shop, { name: '' })).toBe(shop);
    expect(addDataFlowElement(shop, { name: 'A', parent: 'orders' })).toBe(shop);
    expect(addDataFlowElement(shop, { name: 'A', parent: 'nothing' })).toBe(shop);
  });

  it('adds a flow between two elements', () => {
    const next = addDataFlow(shop, { from: 'orders', to: 'checkout', text: '' });
    expect(next.flows.at(-1)).toEqual({
      id: 'orders-take-the-order',
      from: 'orders',
      to: 'checkout',
    });
  });

  it('adds no flow to a boundary or what is not there', () => {
    expect(addDataFlow(shop, { from: 'customer', to: 'datacenter' })).toBe(shop);
    expect(addDataFlow(shop, { from: 'nothing', to: 'checkout' })).toBe(shop);
  });
});

describe('changing a data flow diagram', () => {
  it('renames an element and keeps its id and the name that would be removed', () => {
    const next = changeDataFlowElement(shop, 'orders', { name: 'Archive', color: 'blue' });
    expect(element(next, 'orders')).toMatchObject({ name: 'Archive', color: 'blue' });
    expect(changeDataFlowElement(shop, 'orders', { name: '' })).toBe(shop);
    expect(changeDataFlowElement(shop, 'nothing', { name: 'A' })).toBe(shop);
  });

  it('keeps the type of a boundary that holds something', () => {
    expect(changeDataFlowElement(shop, 'datacenter', { type: 'store' })).toBe(shop);
  });

  it('drops the flows of what becomes a boundary', () => {
    const next = changeDataFlowElement(shop, 'customer', { type: 'boundary' });
    expect(next.flows.map((f) => f.id)).toEqual(['save']);
  });

  it('changes a flow, and removes a text that is emptied', () => {
    const next = changeDataFlow(shop, 'order', { to: 'orders', text: '', protocol: 'SQL' });
    expect(flow(next, 'order')).toEqual({
      id: 'order',
      from: 'customer',
      to: 'orders',
      protocol: 'SQL',
    });
  });

  it('refuses a new end that is a boundary or unknown, and an unknown flow', () => {
    expect(changeDataFlow(shop, 'order', { to: 'datacenter' })).toBe(shop);
    expect(changeDataFlow(shop, 'order', { from: 'nothing' })).toBe(shop);
    expect(changeDataFlow(shop, 'nothing', { text: 'x' })).toBe(shop);
  });

  it('sets direction and spacing', () => {
    expect(setDataFlowDirection(shop, 'left-right').direction).toBe('left-right');
    expect(setDataFlowSpacing(shop, 'compact').spacing).toBe('compact');
    expect(setDataFlowSpacing(shop, undefined)).toBe(shop);
  });
});

describe('moving and nesting elements of a data flow diagram', () => {
  it('moves a boundary by moving what lies in it', () => {
    const next = moveDataFlowElement(shop, 'datacenter', { x: 10, y: 5 });
    expect(element(next, 'checkout').position).toEqual({ x: 370, y: 5 });
    expect(element(next, 'orders').position).toEqual({ x: 730, y: 5 });
    expect(element(next, 'datacenter').position).toBeUndefined();
    expect(element(next, 'customer')).toBe(element(shop, 'customer'));
    expect(moveDataFlowElement(shop, 'orders', { x: 0, y: 0 })).toBe(shop);
  });

  it('puts an element out of its boundary and back', () => {
    const out = setDataFlowParent(shop, 'orders', undefined);
    expect(element(out, 'orders').parent).toBeUndefined();
    expect(element(setDataFlowParent(out, 'orders', 'datacenter'), 'orders').parent).toBe(
      'datacenter',
    );
  });

  it('allows as parent only a boundary outside of what is moved', () => {
    expect(allowedDataFlowParents(shop, 'orders').map((e) => e.id)).toEqual(['datacenter']);
    expect(allowedDataFlowParents(shop, 'datacenter')).toEqual([]);
    expect(setDataFlowParent(shop, 'datacenter', 'datacenter')).toBe(shop);
    expect(setDataFlowParent(shop, 'customer', 'orders')).toBe(shop);
  });

  it('aligns and distributes elements of the same boundary', () => {
    const top = alignDataFlowElements(shop, ['checkout', 'orders'], 'left', boxes);
    expect(element(top, 'orders').position).toEqual({ x: 360, y: 0 });
    expect(alignDataFlowElements(shop, ['customer', 'orders'], 'left', boxes)).toBe(shop);
    let free = setDataFlowParent(shop, ['checkout', 'orders'], undefined);
    free = moveDataFlowElement(free, 'checkout', { x: -260, y: 0 });
    const spread = distributeDataFlowElements(
      free,
      ['customer', 'checkout', 'orders'],
      'across',
      boxes,
    );
    expect(element(spread, 'checkout').position).toEqual({ x: 360, y: 0 });
  });

  it('clears all positions', () => {
    const next = clearDataFlowPositions(shop);
    expect(next.elements.some((e) => e.position)).toBe(false);
    expect(clearDataFlowPositions(next)).toBe(next);
  });
});

describe('deleting from a data flow diagram', () => {
  it('deletes an element with its flows', () => {
    const next = removeDataFlowElement(shop, 'customer');
    expect(next.elements.map((e) => e.id)).toEqual(['datacenter', 'checkout', 'orders']);
    expect(next.flows.map((f) => f.id)).toEqual(['save']);
  });

  it('keeps what lies in a deleted boundary, one level up', () => {
    let nested = addDataFlowElement(shop, { type: 'boundary', name: 'Zone' });
    nested = setDataFlowParent(nested, 'datacenter', 'zone');
    const next = removeDataFlowElement(nested, 'datacenter');
    expect(element(next, 'checkout').parent).toBe('zone');
    expect(element(next, 'orders').parent).toBe('zone');
    expect(next.flows).toEqual(shop.flows);
    expect(removeDataFlowElement(shop, 'datacenter').elements.map((e) => e.parent)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('deletes a flow and nothing for an unknown id', () => {
    expect(removeDataFlow(shop, 'save').flows.map((f) => f.id)).toEqual(['order', 'confirm']);
    expect(removeDataFlow(shop, 'nothing')).toBe(shop);
    expect(removeDataFlowElement(shop, 'nothing')).toBe(shop);
  });
});

describe('addDataFlowElement and annotations', () => {
  it('gives a new element no id that a note or frame has or names', () => {
    const model = parseDataFlowDiagram(
      'kind: data-flow-diagram\nversion: 1\nname: A\nannotations:\n  - {id: note, type: note, text: T, to: note-2}\n',
    );

    expect(addDataFlowElement(model, { name: 'note' }).elements.map(({ id }) => id)).toEqual([
      'note-3',
    ]);
  });
});
