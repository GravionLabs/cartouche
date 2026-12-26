import { type C4Diagram, parseC4Diagram } from '@gravionlabs/cartouche-c4';
import {
  addNewElement,
  isArranged,
  moveElements,
  removeElements,
  renameElement,
  setDirection,
  setSpacing,
} from './c4-changes';
import { searchableC4Elements } from './c4-search';

const diagram: C4Diagram = parseC4Diagram(`kind: c4-diagram
version: 1
name: Shop
elements:
  - id: platform
    type: boundary
    name: Platform
  - id: web
    name: System
    parent: platform
`);

describe('the changes of a C4 diagram', () => {
  it('gives a new element a name no element has', () => {
    const { diagram: next, id } = addNewElement(diagram, 'system');

    expect(next.elements.find((e) => e.id === id)?.name).toBe('System2');
  });

  it('returns the diagram it got where nothing changes', () => {
    expect(moveElements(diagram, [])).toBe(diagram);
    expect(moveElements(diagram, [{ id: 'gone', position: { x: 1, y: 1 } }])).toBe(diagram);
    expect(removeElements(diagram, ['gone'])).toBe(diagram);
    expect(renameElement(diagram, 'web', '  ')).toBe(diagram);
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
  });

  it('gives no position to a boundary that holds something', () => {
    const next = moveElements(diagram, [{ id: 'platform', position: { x: 500, y: 500 } }]);

    expect(isArranged(diagram)).toBe(false);
    expect(next.elements[0]!.position).toBeUndefined();
    expect(next.elements[1]!.position).toBeDefined();
    expect(() => parseC4Diagram(JSON.stringify(next))).not.toThrow();
  });
});

describe('the search of a C4 diagram', () => {
  it('finds elements by name, technology and description, and relations between them', () => {
    const found = searchableC4Elements(
      parseC4Diagram(`kind: c4-diagram
version: 1
name: Shop
elements:
  - id: web
    type: container
    name: Web
    technology: Angular
    description: The storefront
  - id: db
    name: Orders
relations:
  - { id: stores, from: web, to: db, text: stores, technology: SQL }
  - { id: silent, from: db, to: web }
  - { id: dangling, from: web, to: gone, text: lost }
`),
    );

    expect(found).toEqual([
      { id: 'web', texts: ['Web', 'Angular', 'The storefront'] },
      { id: 'db', texts: ['Orders'] },
      { id: 'stores', texts: ['stores', 'SQL'] },
    ]);
  });
});
