import { describe, expect, it } from 'vitest';
import {
  addComponentElement,
  addComponentRelation,
  allowedComponentParents,
  changeComponentElement,
  changeComponentRelation,
  clearComponentPositions,
  type ComponentDiagram,
  componentDiagramKind,
  moveComponentElement,
  moveComponentRelation,
  removeComponentElement,
  removeComponentRelation,
  setComponentDirection,
  setComponentParent,
  setComponentSpacing,
} from '@gravionlabs/cartouche-uml';

const at = (x: number, y: number) => ({ x, y });

/** `shop` holds `orders`, which holds `cart`; `orders` requires `pay`, which `bank` provides. */
const diagram: ComponentDiagram = {
  ...componentDiagramKind.create('Shop'),
  elements: [
    { id: 'shop', type: 'package', name: 'Shop' },
    { id: 'orders', type: 'component', name: 'Orders', stereotype: 'service', parent: 'shop' },
    { id: 'cart', type: 'component', name: 'Cart', parent: 'orders', position: at(10, 20) },
    { id: 'pay', type: 'interface', name: 'Payments', position: at(0, 0) },
    { id: 'bank', type: 'component', name: 'Bank', position: at(100, 100) },
  ],
  relations: [
    { id: 'pays', kind: 'requires', from: 'orders', to: 'pay' },
    { id: 'offers', kind: 'provides', from: 'bank', to: 'pay' },
    { id: 'uses', kind: 'depends-on', from: 'cart', to: 'bank' },
  ],
};
const get = (d: ComponentDiagram, id: string) => d.elements.find((e) => e.id === id);
const ids = (d: ComponentDiagram) => d.elements.map((e) => e.id);

describe('edits of a component diagram', () => {
  it('adds elements with readable and unique ids', () => {
    let next = addComponentElement(diagram, { name: 'Ärger & Co.' });
    expect(next.elements.at(-1)).toEqual({
      id: 'arger-co',
      type: 'component',
      name: 'Ärger & Co.',
    });
    next = addComponentElement(next, { name: 'Bank', type: 'package', stereotype: 'x' });
    expect(next.elements.at(-1)).toEqual({ id: 'bank-2', type: 'package', name: 'Bank' });
    next = addComponentElement(next, { name: '!', type: 'interface' });
    expect(next.elements.at(-1)!.id).toBe('interface');
  });

  it('adds an element into another, which loses its position', () => {
    const next = addComponentElement(diagram, { name: 'Vault', parent: 'bank' });
    expect(get(next, 'vault')!.parent).toBe('bank');
    expect(get(next, 'bank')!.position).toBeUndefined();
  });

  it('adds no element without name or in one that cannot hold it', () => {
    expect(addComponentElement(diagram, { name: '' })).toBe(diagram);
    expect(addComponentElement(diagram, { name: 'A', parent: 'x' })).toBe(diagram);
    expect(addComponentElement(diagram, { name: 'A', parent: 'pay' })).toBe(diagram);
    expect(addComponentElement(diagram, { name: 'A', type: 'package', parent: 'bank' })).toBe(
      diagram,
    );
  });

  it('changes an element', () => {
    const next = changeComponentElement(diagram, 'orders', { name: 'Order', color: 'red' });
    expect(get(next, 'orders')).toMatchObject({ name: 'Order', color: 'red' });
    expect(next.relations).toBe(diagram.relations);
    expect(changeComponentElement(diagram, 'orders', { name: '' })).toBe(diagram);
    expect(changeComponentElement(diagram, 'orders', { name: 'Orders' })).toBe(diagram);
    expect(changeComponentElement(diagram, 'pay', { stereotype: 'x' })).toBe(diagram);
    expect(changeComponentElement(diagram, 'x', { name: 'A' })).toBe(diagram);
  });

  it('changes a type only where it fits, and drops what the new type cannot have', () => {
    // It lies in a component, holds a component, and holds a package.
    expect(changeComponentElement(diagram, 'cart', { type: 'package' })).toBe(diagram);
    expect(changeComponentElement(diagram, 'orders', { type: 'interface' })).toBe(diagram);
    const nested = addComponentElement(diagram, { name: 'Sub', type: 'package', parent: 'shop' });
    expect(changeComponentElement(nested, 'shop', { type: 'component' })).toBe(nested);

    const next = changeComponentElement(diagram, 'orders', { type: 'package' });
    expect(get(next, 'orders')!.stereotype).toBeUndefined();
    expect(next.relations.map((r) => r.id)).toEqual(['offers', 'uses']);
    const face = changeComponentElement(diagram, 'bank', { type: 'interface' });
    expect(face.relations.map((r) => r.id)).toEqual(['pays']);
  });

  it('moves an element with those in it', () => {
    const next = moveComponentElement(diagram, 'shop', at(5, 5));
    expect(get(next, 'cart')!.position).toEqual(at(15, 25));
    expect(get(next, 'shop')!.position).toBeUndefined();
    expect(get(next, 'orders')!.position).toBeUndefined();
    expect(get(next, 'bank')).toBe(get(diagram, 'bank'));
  });

  it('moves an element without position from the place it is drawn at', () => {
    const free = clearComponentPositions(diagram);
    const next = moveComponentElement(free, 'bank', at(1.4, 2), new Map([['bank', at(10, 10)]]));
    expect(get(next, 'bank')!.position).toEqual(at(11, 12));
    expect(moveComponentElement(free, 'bank', at(1, 1))).toBe(free);
    expect(moveComponentElement(diagram, 'bank', at(0, 0))).toBe(diagram);
    expect(moveComponentElement(diagram, 'bank', at(NaN, 0))).toBe(diagram);
    expect(moveComponentElement(diagram, 'x', at(1, 1))).toBe(diagram);
  });

  it('puts an element into another and takes it out', () => {
    const inside = setComponentParent(diagram, 'cart', 'bank');
    expect(get(inside, 'cart')).toMatchObject({ parent: 'bank', position: at(10, 20) });
    expect(get(inside, 'bank')!.position).toBeUndefined();
    expect(get(setComponentParent(inside, 'cart', undefined), 'cart')!.parent).toBeUndefined();
  });

  it('makes no circle, puts nothing into an interface and no package into a component', () => {
    expect(setComponentParent(diagram, 'shop', 'shop')).toBe(diagram);
    expect(setComponentParent(diagram, 'orders', 'cart')).toBe(diagram);
    expect(setComponentParent(diagram, 'bank', 'pay')).toBe(diagram);
    expect(setComponentParent(diagram, 'shop', 'bank')).toBe(diagram);
    expect(setComponentParent(diagram, 'cart', 'x')).toBe(diagram);
    expect(setComponentParent(diagram, 'cart', 'orders')).toBe(diagram);
  });

  it('offers as parent what it accepts as one', () => {
    for (const { id } of diagram.elements) {
      const allowed = allowedComponentParents(diagram, id).map((e) => e.id);
      for (const parent of ids(diagram)) {
        const holds = get(diagram, id)!.parent === parent;
        const accepted = setComponentParent(diagram, id, parent) !== diagram;
        expect(allowed.includes(parent), `${id} in ${parent}`).toBe(accepted || holds);
      }
    }
    expect(allowedComponentParents(diagram, 'x')).toEqual([]);
  });

  it('removes an element with those in it and all their relations', () => {
    const next = removeComponentElement(diagram, 'shop');
    expect(ids(next)).toEqual(['pay', 'bank']);
    expect(next.relations.map((r) => r.id)).toEqual(['offers']);
    expect(removeComponentElement(diagram, 'x')).toBe(diagram);
  });

  it('adds relations that the errors allow', () => {
    const next = addComponentRelation(diagram, {
      kind: 'depends-on',
      from: 'bank',
      to: 'shop',
      label: '',
    });
    expect(next.relations.at(-1)).toEqual({
      id: 'bank-shop',
      kind: 'depends-on',
      from: 'bank',
      to: 'shop',
    });
    for (const [kind, from, to] of [
      ['requires', 'shop', 'pay'],
      ['provides', 'bank', 'orders'],
      ['depends-on', 'bank', 'pay'],
      ['depends-on', 'bank', 'bank'],
      ['depends-on', 'bank', 'x'],
    ] as const) {
      expect(addComponentRelation(diagram, { kind, from, to })).toBe(diagram);
    }
  });

  it('changes, moves and removes relations', () => {
    const labelled = changeComponentRelation(diagram, 'pays', { label: 'card' });
    expect(labelled.relations[0]!.label).toBe('card');
    expect(changeComponentRelation(diagram, 'pays', { kind: 'provides' }).relations[0]!.kind).toBe(
      'provides',
    );
    expect(changeComponentRelation(diagram, 'pays', { kind: 'depends-on' })).toBe(diagram);
    expect(changeComponentRelation(diagram, 'pays', { from: 'shop' })).toBe(diagram);
    expect(changeComponentRelation(diagram, 'pays', { to: 'x' })).toBe(diagram);
    expect(changeComponentRelation(diagram, 'uses', { to: 'cart' })).toBe(diagram);
    expect(changeComponentRelation(diagram, 'uses', { to: '' })).toBe(diagram);
    expect(changeComponentRelation(diagram, 'x', { label: 'a' })).toBe(diagram);

    expect(moveComponentRelation(diagram, 'uses', 0).relations[0]!.id).toBe('uses');
    expect(moveComponentRelation(diagram, 'uses', 3)).toBe(diagram);
    expect(removeComponentRelation(diagram, 'uses').relations).toHaveLength(2);
    expect(removeComponentRelation(diagram, 'x')).toBe(diagram);
  });

  it('repairs a broken relation one end after the other', () => {
    const broken: ComponentDiagram = {
      ...diagram,
      relations: [{ id: 'r', kind: 'requires', from: 'ghost', to: 'gone' }],
    };
    const half = changeComponentRelation(broken, 'r', { from: 'bank' });
    expect(half.relations[0]).toMatchObject({ from: 'bank', to: 'gone' });
    expect(changeComponentRelation(half, 'r', { to: 'pay' }).relations[0]!.to).toBe('pay');
  });

  it('sets direction and spacing', () => {
    const next = setComponentSpacing(setComponentDirection(diagram, 'left-right'), 'compact');
    expect(next).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setComponentDirection(diagram, undefined)).toBe(diagram);
    expect(setComponentSpacing(next, 'compact')).toBe(next);
  });
});
