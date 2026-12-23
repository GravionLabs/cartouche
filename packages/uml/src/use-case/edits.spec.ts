import { describe, expect, it } from 'vitest';
import {
  addUseCaseElement,
  addUseCaseRelation,
  allowedUseCaseParents,
  changeUseCaseElement,
  changeUseCaseRelation,
  clearUseCasePositions,
  moveUseCaseElement,
  moveUseCaseRelation,
  removeUseCaseElement,
  removeUseCaseRelation,
  setUseCaseDirection,
  setUseCaseParent,
  setUseCaseSpacing,
  type UseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

const at = (x: number, y: number) => ({ x, y });

/** `shop` holds `order`, which includes `pay`; `member` is a `customer`, who orders. */
const diagram: UseCaseDiagram = {
  ...useCaseDiagramKind.create!('Shop'),
  elements: [
    { id: 'customer', type: 'actor', name: 'Customer', position: at(0, 0) },
    { id: 'member', type: 'actor', name: 'Member', stereotype: 'person' },
    { id: 'shop', type: 'system', name: 'Shop' },
    { id: 'order', type: 'use-case', name: 'Order', parent: 'shop', position: at(10, 20) },
    { id: 'pay', type: 'use-case', name: 'Pay', parent: 'shop' },
    { id: 'help', type: 'use-case', name: 'Help', position: at(100, 100) },
    { id: 'bank', type: 'system', name: 'Bank', position: at(200, 0) },
  ],
  relations: [
    { id: 'orders', kind: 'association', from: 'customer', to: 'order' },
    { id: 'is', kind: 'generalization', from: 'member', to: 'customer' },
    { id: 'paid', kind: 'include', from: 'order', to: 'pay' },
    { id: 'helps', kind: 'extend', from: 'help', to: 'order' },
  ],
};
const get = (d: UseCaseDiagram, id: string) => d.elements.find((e) => e.id === id);
const ids = (d: UseCaseDiagram) => d.elements.map((e) => e.id);
const relationIds = (d: UseCaseDiagram) => d.relations.map((r) => r.id);

describe('edits of a use case diagram', () => {
  it('adds elements with readable and unique ids', () => {
    let next = addUseCaseElement(diagram, { name: 'Ärger & Co.' });
    expect(next.elements.at(-1)).toEqual({ id: 'arger-co', type: 'use-case', name: 'Ärger & Co.' });
    next = addUseCaseElement(next, { name: 'Pay', stereotype: 'x' });
    expect(next.elements.at(-1)).toEqual({ id: 'pay-2', type: 'use-case', name: 'Pay' });
    next = addUseCaseElement(next, { name: '!', type: 'actor', stereotype: 'system' });
    expect(next.elements.at(-1)).toMatchObject({ id: 'actor', stereotype: 'system' });
  });

  it('adds a use case into a system, which loses its position', () => {
    const next = addUseCaseElement(diagram, { name: 'Transfer', parent: 'bank' });
    expect(get(next, 'transfer')!.parent).toBe('bank');
    expect(get(next, 'bank')!.position).toBeUndefined();
  });

  it('adds no element without name, with a parent that is no system or an actor in one', () => {
    expect(addUseCaseElement(diagram, { name: '' })).toBe(diagram);
    expect(addUseCaseElement(diagram, { name: 'A', parent: 'x' })).toBe(diagram);
    expect(addUseCaseElement(diagram, { name: 'A', parent: 'pay' })).toBe(diagram);
    expect(addUseCaseElement(diagram, { name: 'A', type: 'actor', parent: 'shop' })).toBe(diagram);
    expect(addUseCaseElement(diagram, { name: 'A', type: 'system', parent: 'shop' })).toBe(diagram);
  });

  it('changes an element', () => {
    const next = changeUseCaseElement(diagram, 'order', { name: 'Buy', color: 'red' });
    expect(get(next, 'order')).toMatchObject({ name: 'Buy', color: 'red' });
    expect(next.relations).toBe(diagram.relations);
    expect(changeUseCaseElement(diagram, 'order', { name: '' })).toBe(diagram);
    expect(changeUseCaseElement(diagram, 'order', { name: 'Order' })).toBe(diagram);
    expect(changeUseCaseElement(diagram, 'order', { stereotype: 'x' })).toBe(diagram);
    expect(changeUseCaseElement(diagram, 'x', { name: 'A' })).toBe(diagram);
  });

  it('changes a type only where it fits, and drops what the new type cannot have', () => {
    expect(changeUseCaseElement(diagram, 'order', { type: 'actor' })).toBe(diagram);
    expect(changeUseCaseElement(diagram, 'shop', { type: 'use-case' })).toBe(diagram);
    const next = changeUseCaseElement(diagram, 'member', { type: 'use-case' });
    expect(get(next, 'member')!.stereotype).toBeUndefined();
    expect(relationIds(next)).toEqual(['orders', 'paid', 'helps']);
    expect(relationIds(changeUseCaseElement(diagram, 'help', { type: 'system' }))).toEqual([
      'orders',
      'is',
      'paid',
    ]);
  });

  it('takes the position of a system that becomes one that use cases lie in', () => {
    const broken: UseCaseDiagram = {
      ...diagram,
      elements: [...diagram.elements, { id: 'a', type: 'actor', name: 'A', parent: 'bank' }],
    };
    const next = changeUseCaseElement(broken, 'a', { type: 'use-case' });
    expect(get(next, 'bank')!.position).toBeUndefined();
  });

  it('moves a system with the use cases in it', () => {
    const next = moveUseCaseElement(diagram, 'shop', at(5, 5), new Map([['pay', at(1, 1)]]));
    expect(get(next, 'order')!.position).toEqual(at(15, 25));
    expect(get(next, 'pay')!.position).toEqual(at(6, 6));
    expect(get(next, 'shop')!.position).toBeUndefined();
    expect(get(next, 'help')).toBe(get(diagram, 'help'));
  });

  it('moves an element from its place or the one it is drawn at', () => {
    expect(get(moveUseCaseElement(diagram, 'bank', at(1.4, 2)), 'bank')!.position).toEqual(
      at(201, 2),
    );
    expect(moveUseCaseElement(diagram, 'member', at(1, 1))).toBe(diagram);
    expect(moveUseCaseElement(diagram, 'help', at(0, 0))).toBe(diagram);
    expect(moveUseCaseElement(diagram, 'help', at(NaN, 0))).toBe(diagram);
    expect(moveUseCaseElement(diagram, 'x', at(1, 1))).toBe(diagram);
  });

  it('puts a use case into a system and takes it out', () => {
    const inside = setUseCaseParent(diagram, 'help', 'bank');
    expect(get(inside, 'help')).toMatchObject({ parent: 'bank', position: at(100, 100) });
    expect(get(inside, 'bank')!.position).toBeUndefined();
    expect(get(setUseCaseParent(inside, 'help', undefined), 'help')!.parent).toBeUndefined();
    expect(setUseCaseParent(diagram, 'help', 'pay')).toBe(diagram);
    expect(setUseCaseParent(diagram, 'help', 'x')).toBe(diagram);
    expect(setUseCaseParent(diagram, 'customer', 'shop')).toBe(diagram);
    expect(setUseCaseParent(diagram, 'bank', 'shop')).toBe(diagram);
    expect(setUseCaseParent(diagram, 'order', 'shop')).toBe(diagram);
  });

  it('offers the systems as parents of use cases only', () => {
    expect(allowedUseCaseParents(diagram, 'help').map((e) => e.id)).toEqual(['shop', 'bank']);
    expect(allowedUseCaseParents(diagram, 'customer')).toEqual([]);
    expect(allowedUseCaseParents(diagram, 'x')).toEqual([]);
  });

  it('removes a system with its use cases and all their relations', () => {
    const next = removeUseCaseElement(diagram, 'shop');
    expect(ids(next)).toEqual(['customer', 'member', 'help', 'bank']);
    expect(relationIds(next)).toEqual(['is']);
    expect(removeUseCaseElement(diagram, 'x')).toBe(diagram);
  });

  it('adds relations that the errors allow', () => {
    const next = addUseCaseRelation(diagram, {
      kind: 'association',
      from: 'help',
      to: 'member',
      label: '',
    });
    expect(next.relations.at(-1)).toEqual({
      id: 'help-member',
      kind: 'association',
      from: 'help',
      to: 'member',
    });
    for (const [kind, from, to] of [
      ['association', 'order', 'pay'],
      ['association', 'customer', 'shop'],
      ['include', 'customer', 'pay'],
      ['include', 'help', 'help'],
      ['include', 'pay', 'order'],
      ['generalization', 'customer', 'member'],
      ['generalization', 'member', 'help'],
      ['extend', 'help', 'x'],
    ] as const) {
      expect(addUseCaseRelation(diagram, { kind, from, to }), `${kind} ${from} ${to}`).toBe(
        diagram,
      );
    }
  });

  it('changes, moves and removes relations', () => {
    expect(changeUseCaseRelation(diagram, 'paid', { label: 'card' }).relations[2]!.label).toBe(
      'card',
    );
    // Turning it round closes no circle, as it is the only one.
    expect(
      changeUseCaseRelation(diagram, 'paid', { from: 'pay', to: 'order' }).relations[2]!.from,
    ).toBe('pay');
    expect(changeUseCaseRelation(diagram, 'helps', { kind: 'include' }).relations[3]!.kind).toBe(
      'include',
    );
    expect(changeUseCaseRelation(diagram, 'helps', { from: 'pay', kind: 'include' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'orders', { to: 'member' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'paid', { to: 'order' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'paid', { to: 'shop' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'paid', { to: 'x' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'paid', { to: '' })).toBe(diagram);
    expect(changeUseCaseRelation(diagram, 'x', { label: 'a' })).toBe(diagram);

    expect(moveUseCaseRelation(diagram, 'helps', 0).relations[0]!.id).toBe('helps');
    expect(moveUseCaseRelation(diagram, 'helps', 4)).toBe(diagram);
    expect(removeUseCaseRelation(diagram, 'helps').relations).toHaveLength(3);
    expect(removeUseCaseRelation(diagram, 'x')).toBe(diagram);
  });

  it('repairs a broken relation one end after the other', () => {
    const broken: UseCaseDiagram = {
      ...diagram,
      relations: [{ id: 'r', kind: 'include', from: 'ghost', to: 'gone' }],
    };
    expect(changeUseCaseRelation(broken, 'r', { from: 'customer' })).toBe(broken);
    const half = changeUseCaseRelation(broken, 'r', { from: 'order' });
    expect(half.relations[0]).toMatchObject({ from: 'order', to: 'gone' });
    expect(changeUseCaseRelation(half, 'r', { to: 'pay' }).relations[0]!.to).toBe('pay');

    const systems: UseCaseDiagram = {
      ...diagram,
      relations: [{ id: 'r', kind: 'association', from: 'shop', to: 'bank' }],
    };
    const one = changeUseCaseRelation(systems, 'r', { from: 'customer' });
    expect(one.relations[0]).toMatchObject({ from: 'customer', to: 'bank' });
    expect(changeUseCaseRelation(one, 'r', { to: 'pay' }).relations[0]!.to).toBe('pay');
  });

  it('clears positions, and sets direction and spacing', () => {
    const free = clearUseCasePositions(diagram);
    expect(free.elements.every((e) => !e.position)).toBe(true);
    expect(clearUseCasePositions(free)).toBe(free);
    const next = setUseCaseSpacing(setUseCaseDirection(diagram, 'left-right'), 'compact');
    expect(next).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setUseCaseDirection(diagram, undefined)).toBe(diagram);
    expect(setUseCaseSpacing(next, 'compact')).toBe(next);
  });
});
