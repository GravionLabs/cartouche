import { type DataFlowDiagram, parseDataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import {
  addElementAt,
  addElementBeside,
  addNewElement,
  isArranged,
  moveElements,
  removeElements,
  renameElement,
  setDirection,
  setSpacing,
} from './dfd-changes';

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
