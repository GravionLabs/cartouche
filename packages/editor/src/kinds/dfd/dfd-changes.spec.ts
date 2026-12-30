import {
  type DataFlowDiagram,
  layoutDataFlowDiagram,
  parseDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import { addedNext, nextTypesOf } from '../next-changes';
import {
  addElementAt,
  addElementBeside,
  addNewElement,
  DFD_NESTING,
  addNextElement,
  DFD_NEXT,
  insertElement,
  isArranged,
  moveElements,
  moveFlowEnd,
  relate,
  removeElements,
  renameElement,
  setDirection,
  setFlowText,
  setSpacing,
} from './dfd-changes';
import { droppedElements, markedTarget } from '../nested-changes';

const diagram: DataFlowDiagram = parseDataFlowDiagram(`kind: data-flow-diagram
version: 1
name: Shop
elements:
  - { id: cloud, type: boundary, name: Cloud }
  - { id: zone, type: boundary, name: Zone, parent: cloud }
  - { id: web, name: Process, parent: zone, description: Checks }
  - { id: customer, type: external, name: Customer }
flows:
  - { id: order, from: customer, to: web, text: order, protocol: HTTPS }
`);
const elementOf = ({ elements }: DataFlowDiagram, id: string | undefined) =>
  elements.find((e) => e.id === id);

describe('the changes of a data flow diagram', () => {
  it.each([
    ['external', 'External entity'],
    ['process', 'Process 2'],
    ['store', 'Data store'],
    ['boundary', 'Trust boundary'],
  ] as const)('adds an element of the type %s with a name no element has', (type, name) => {
    const { diagram: next, id } = addNewElement(diagram, type);

    expect(elementOf(next, id)).toEqual({ id, type, name });
    expect(next.elements).toHaveLength(5);
  });

  it('adds an element of the same type beside another one, in its boundary', () => {
    const { diagram: next, id } = addElementBeside(diagram, 'web');

    expect(elementOf(next, id)).toMatchObject({ type: 'process', parent: 'zone' });
    expect(addElementBeside(diagram, 'gone')).toEqual({ diagram });
  });

  it('returns the diagram it got where nothing changes', () => {
    expect(moveElements(diagram, [])).toBe(diagram);
    expect(moveElements(diagram, [{ id: 'gone', position: { x: 1, y: 1 } }])).toBe(diagram);
    expect(removeElements(diagram, ['gone'])).toBe(diagram);
    expect(renameElement(diagram, 'web', '  ')).toBe(diagram);
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
  });

  it('moves a boundary by what lies in it, and gives it no position', () => {
    const placed = moveElements(diagram, [{ id: 'web', position: { x: 100, y: 200 } }]);
    const frame = { x: 60, y: 122 };
    const next = moveElements(placed, [{ id: 'zone', position: { x: frame.x + 30, y: frame.y } }]);

    expect(isArranged(diagram)).toBe(false);
    expect(elementOf(placed, 'web')?.position).toEqual({ x: 100, y: 200 });
    expect(elementOf(next, 'web')?.position).toEqual({ x: 130, y: 200 });
    expect(elementOf(next, 'zone')).not.toHaveProperty('position');
    expect(() => parseDataFlowDiagram(JSON.stringify(next))).not.toThrow();
  });

  it('keeps an element in its boundary, however far it is moved', () => {
    const next = moveElements(diagram, [
      { id: 'web', position: { x: 5000, y: 5000 }, at: { x: 5010, y: 5010 } },
    ]);

    expect(elementOf(next, 'web')).toMatchObject({ parent: 'zone', description: 'Checks' });
  });

  it('removes an element with its flows, and keeps what lies in a removed boundary', () => {
    expect(removeElements(diagram, ['customer'])).toMatchObject({ flows: [] });

    const next = removeElements(diagram, ['zone']);
    expect(elementOf(next, 'web')?.parent).toBe('cloud');
    expect(next.flows).toEqual(diagram.flows);

    expect(removeElements(diagram, ['order']).flows).toEqual([]);
  });

  it('moves and adds beside a parent that is no boundary, which the document keeps', () => {
    const wrong: DataFlowDiagram = {
      ...diagram,
      elements: [
        { id: 'a', type: 'process', name: 'A', position: { x: 0, y: 0 } },
        { id: 'b', type: 'process', name: 'B', parent: 'a', position: { x: 400, y: 0 } },
      ],
      flows: [],
    };

    const moved = moveElements(wrong, [{ id: 'a', position: { x: 0, y: 300 } }]);
    expect(moved.elements).toEqual([
      { ...wrong.elements[0], position: { x: 0, y: 300 } },
      wrong.elements[1],
    ]);
    expect(moveElements(wrong, [{ id: 'a', position: { x: 0, y: 0 } }])).toBe(wrong);

    const { diagram: added } = addElementAt(wrong, 'store', { at: { x: 900, y: 900 } });
    expect(added.elements[1]).toBe(wrong.elements[1]);
    expect(added.elements[2]).toMatchObject({ type: 'store' });
  });
});

describe('dropping elements of a data flow diagram', () => {
  const rects = DFD_NESTING.rects(diagram);
  const middle = (id: string) => {
    const { x, y, width, height } = rects.get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const OUTSIDE = { x: 4000, y: 4000 };
  const drop = (from: DataFlowDiagram, id: string, at: { x: number; y: number }) =>
    droppedElements(DFD_NESTING, from, [{ id, position: at, at }]);

  it('puts an element into a boundary, also one in another, and marks it', () => {
    const at = middle('web');

    expect(markedTarget(DFD_NESTING, diagram, { ids: ['customer'], at })).toBe('zone');
    const { diagram: next, message } = drop(diagram, 'customer', at);

    expect(elementOf(next, 'customer')?.parent).toBe('zone');
    expect(message).toBe('Customer moved into Zone');
    expect(next.flows).toEqual(diagram.flows);
  });

  it('takes an element out of all boundaries, and fills the emptied one again', () => {
    const { diagram: out, message } = drop(diagram, 'web', OUTSIDE);

    expect(elementOf(out, 'web')).not.toHaveProperty('parent');
    expect(message).toBe('Process moved out of Zone');

    const { x, y, width, height } = DFD_NESTING.rects(out).get('zone')!;
    const back = drop(out, 'web', { x: x + width / 2, y: y + height / 2 });
    expect(elementOf(back.diagram, 'web')?.parent).toBe('zone');
    expect(back.message).toBe('Process moved into Zone');
  });

  it('takes a boundary with its content out of another one, and puts it back', () => {
    const { diagram: out } = drop(diagram, 'zone', OUTSIDE);

    expect(elementOf(out, 'zone')).not.toHaveProperty('parent');
    expect(elementOf(out, 'web')?.parent).toBe('zone');

    const { x, y, width, height } = DFD_NESTING.rects(out).get('cloud')!;
    const back = drop(out, 'zone', { x: x + width / 2, y: y + height / 2 });
    expect(elementOf(back.diagram, 'zone')?.parent).toBe('cloud');
    expect(elementOf(back.diagram, 'web')?.parent).toBe('zone');
    expect(back.message).toBe('Zone moved into Cloud');
  });

  it.each(['cloud', 'zone', 'web'])('refuses to drop the boundary cloud on %s', (over) => {
    const at = middle(over);

    expect(markedTarget(DFD_NESTING, diagram, { ids: ['cloud'], at })).toBeUndefined();
    const { diagram: next, message } = drop(diagram, 'cloud', at);
    expect(elementOf(next, 'cloud')).not.toHaveProperty('parent');
    expect(elementOf(next, 'zone')?.parent).toBe('cloud');
    expect(message).toBeUndefined();
  });

  it('refuses a boundary that lies in the dropped one by a parent that is not shown', () => {
    const wrong = parseDataFlowDiagram(`kind: data-flow-diagram
version: 1
name: Wrong
elements:
  - { id: outer, type: boundary, name: Outer }
  - { id: step, name: Step, parent: outer }
  - { id: odd, type: boundary, name: Odd, parent: step }
`);
    const { x, y, width, height } = DFD_NESTING.rects(wrong).get('odd')!;

    const { diagram: next, message } = drop(wrong, 'outer', {
      x: x + width / 2,
      y: y + height / 2,
    });

    expect(elementOf(next, 'outer')).not.toHaveProperty('parent');
    expect(message).toBeUndefined();
  });
});

describe('the flows of a data flow diagram', () => {
  const ends = ({ flows }: DataFlowDiagram) => flows.map(({ from, to }) => `${from}>${to}`);

  it('connects two elements, but no boundary and not an element with itself', () => {
    const { diagram: next, id } = relate(diagram, { sourceId: 'web', targetId: 'customer' });

    expect(next.flows.at(-1)).toEqual({ id, from: 'web', to: 'customer' });
    expect(relate(diagram, { sourceId: 'web', targetId: 'cloud' })).toEqual({ diagram });
    expect(relate(diagram, { sourceId: 'web', targetId: 'web' })).toEqual({ diagram });
  });

  it('moves an end of a flow, and sets and removes its text', () => {
    const more = addNewElement(diagram, 'store');
    const moved = moveFlowEnd(more.diagram, {
      id: 'order',
      sourceId: 'customer',
      targetId: more.id!,
    });

    expect(ends(moved)).toEqual([`customer>${more.id}`]);
    expect(moveFlowEnd(diagram, { id: 'order', sourceId: 'customer', targetId: 'zone' })).toBe(
      diagram,
    );
    expect(moveFlowEnd(diagram, { id: 'order', sourceId: 'web', targetId: 'web' })).toBe(diagram);
    expect(setFlowText(diagram, 'order', ' pay ').flows[0]!.text).toBe('pay');
    expect(setFlowText(diagram, 'order', ' ').flows[0]).not.toHaveProperty('text');
  });

  it.each(['web', 'customer'])('offers all that ends a flow after %s, a process first', (from) => {
    const at = { x: 3000, y: 3000 };

    expect(nextTypesOf(DFD_NEXT, diagram, { sourceId: from, at }).types).toEqual([
      'process',
      'store',
      'external',
    ]);
  });

  it('adds into the boundary where the line was let go, with the flow', () => {
    const { x, y, width, height } = layoutDataFlowDiagram(diagram).elements.get('cloud')!;
    const at = { x: x + width - 2, y: y + height - 2 };

    const { diagram: next, id } = addedNext(DFD_NEXT, diagram, {
      sourceId: 'customer',
      type: 'store',
      kind: 'flow' as const,
      at,
    });

    expect(elementOf(next, id)).toMatchObject({ type: 'store', parent: 'cloud' });
    expect(ends(next)).toEqual(['customer>web', `customer>${id}`]);
  });

  it('adds outside of all boundaries elsewhere', () => {
    const { diagram: next, id } = addedNext(DFD_NEXT, diagram, {
      sourceId: 'web',
      type: 'external',
      kind: 'flow' as const,
      at: { x: 3000, y: 3000 },
    });

    expect(elementOf(next, id)).not.toHaveProperty('parent');
    expect(ends(next).at(-1)).toBe(`web>${id}`);
  });

  it('adds the next element in the boundary of the one before, without storing places', () => {
    const { diagram: next, id } = addNextElement(diagram, 'web', 'store');

    expect(elementOf(next, id)).toEqual({ id, type: 'store', name: 'Data store', parent: 'zone' });
    expect(ends(next).at(-1)).toBe(`web>${id}`);
    expect(isArranged(next)).toBe(false);
    expect(addNextElement(diagram, 'zone', 'store')).toEqual({ diagram });
    expect(addNextElement(diagram, 'gone', 'store')).toEqual({ diagram });
  });

  it('inserts into a flow, whose text stays with the first half', () => {
    const { diagram: next, id } = insertElement(diagram, 'order', {
      type: 'process',
      at: { x: 0, y: 0 },
    });

    expect(next.flows[0]).toEqual({ ...diagram.flows[0], to: id });
    expect(ends(next)).toEqual([`customer>${id}`, `${id}>web`]);
    expect(elementOf(next, id)).not.toHaveProperty('parent');
    expect(insertElement(diagram, 'gone', { type: 'process', at: { x: 0, y: 0 } })).toEqual({
      diagram,
    });
  });
});
