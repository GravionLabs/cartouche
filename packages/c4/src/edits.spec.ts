import {
  addC4Element,
  addC4Relation,
  alignC4Elements,
  allowedC4Parents,
  type C4Diagram,
  changeC4Element,
  changeC4Relation,
  clearC4Positions,
  distributeC4Elements,
  moveC4Element,
  moveC4Relation,
  parseC4Diagram,
  removeC4Element,
  removeC4Relation,
  serializeC4Diagram,
  setC4Direction,
  setC4Parent,
  setC4Spacing,
  validateC4Diagram,
} from '@gravionlabs/cartouche-c4';
import { describe, expect, it } from 'vitest';
import { shop } from './testing-diagrams-shop';
import { boxes } from './testing-layout';

/** Frozen all the way down, so that an edit that writes into its input fails. */
const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
freeze(shop);

const element = (d: C4Diagram, id: string) => d.elements.find((e) => e.id === id)!;
const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);
const readable = (d: C4Diagram) => expect(parseC4Diagram(serializeC4Diagram(d))).toEqual(d);

describe('edits of C4 elements', () => {
  it('adds a system with an id made from its name', () => {
    const next = addC4Element(shop, {
      name: 'Mail Ser\u00fcice',
      description: '',
      external: false,
    });
    expect(next.elements.at(-1)).toStrictEqual({
      id: 'mail-seruice',
      type: 'system',
      name: 'Mail Ser\u00fcice',
    });
    expect(addC4Element(next, { name: 'Web' }).elements.at(-1)!.id).toBe('web-2');
    expect(addC4Element(shop, { name: '!?', type: 'person' }).elements.at(-1)!.id).toBe('person');
  });

  it('keeps technology and shape only of a container, and not the default shape', () => {
    const fields = { name: 'X', technology: 'Go', shape: 'queue' } as const;
    expect(addC4Element(shop, fields).elements.at(-1)).not.toHaveProperty('technology');
    expect(addC4Element(shop, { ...fields, type: 'container' }).elements.at(-1)).toMatchObject({
      technology: 'Go',
      shape: 'queue',
    });
    const plain = addC4Element(shop, { name: 'X', type: 'container', shape: 'application' });
    expect(plain.elements.at(-1)).not.toHaveProperty('shape');
  });

  it('adds into a boundary only, which loses its position', () => {
    expect(addC4Element(shop, { name: '' })).toBe(shop);
    expect(addC4Element(shop, { name: 'X', parent: 'web' })).toBe(shop);
    expect(addC4Element(shop, { name: 'X', parent: 'nothing' })).toBe(shop);
    const empty = addC4Element(shop, { name: 'Ops', type: 'boundary', position: { x: 1, y: 2 } });
    const next = addC4Element(empty, { name: 'Log', parent: 'ops' });
    expect(element(next, 'ops')).not.toHaveProperty('position');
    expect(element(next, 'log').parent).toBe('ops');
    readable(next);
  });

  it('changes fields, keeping the id and the name', () => {
    const next = changeC4Element(shop, 'web', { name: 'Site', color: undefined });
    expect(element(next, 'web')).toMatchObject({ name: 'Site', technology: 'Angular' });
    expect(element(next, 'web')).not.toHaveProperty('color');
    expect(changeC4Element(shop, 'web', { name: '' })).toBe(shop);
    expect(changeC4Element(shop, 'web', { technology: 'Angular', shape: 'application' })).toBe(
      shop,
    );
    expect(changeC4Element(shop, 'payments', { external: true, technology: 'x' })).toBe(shop);
    expect(changeC4Element(shop, 'nothing', { name: 'x' })).toBe(shop);
  });

  it('drops technology and shape with the type of a container', () => {
    const next = changeC4Element(shop, 'database', { type: 'system' });
    expect(element(next, 'database')).not.toHaveProperty('technology');
    expect(element(next, 'database')).not.toHaveProperty('shape');
    expect(next.relations).toBe(shop.relations);
    readable(next);
  });

  it('drops the relations of what becomes a boundary', () => {
    const next = changeC4Element(shop, 'payments', { type: 'boundary' });
    expect(ids(next.relations)).toEqual(['orders', 'stores']);
    readable(next);
  });

  it('keeps the type of a boundary that holds something', () => {
    expect(changeC4Element(shop, 'shop', { type: 'system' })).toBe(shop);
    const empty = addC4Element(shop, { name: 'Ops', type: 'boundary' });
    expect(element(changeC4Element(empty, 'ops', { type: 'person' }), 'ops').type).toBe('person');
  });

  it('takes the position of what holds something and becomes a boundary', () => {
    const wrong = parseC4Diagram(`kind: c4-diagram
version: 1
name: A
elements:
  - { id: a, name: A, position: { x: 1, y: 2 } }
  - { id: b, name: B, parent: a }
`);
    const next = changeC4Element(wrong, 'a', { type: 'boundary' });
    expect(element(next, 'a')).not.toHaveProperty('position');
    readable(next);
  });

  it('moves an element, and a boundary with what it holds', () => {
    const next = moveC4Element(shop, 'company', { x: 10.4, y: -5 });
    expect(element(next, 'web').position).toEqual({ x: 10, y: 195 });
    expect(element(next, 'database').position).toEqual({ x: 310, y: 255 });
    expect(element(next, 'company')).not.toHaveProperty('position');
    expect(element(next, 'customer').position).toEqual({ x: 0, y: 0 });
    expect(moveC4Element(shop, 'web', { x: 0.2, y: 0 })).toBe(shop);
    expect(moveC4Element(shop, 'web', { x: NaN, y: 0 })).toBe(shop);
    expect(moveC4Element(shop, 'nothing', { x: 1, y: 1 })).toBe(shop);
    const cleared = clearC4Positions(shop);
    expect(moveC4Element(cleared, 'web', { x: 1, y: 1 })).toBe(cleared);
    const placed = moveC4Element(
      cleared,
      'web',
      { x: 1, y: 1 },
      new Map([['web', { x: 2, y: 3 }]]),
    );
    expect(element(placed, 'web').position).toEqual({ x: 3, y: 4 });
  });

  it('removes an element with its relations', () => {
    const next = removeC4Element(shop, 'web');
    expect(ids(next.elements)).not.toContain('web');
    expect(next.relations).toEqual([]);
    expect(removeC4Element(shop, 'nothing')).toBe(shop);
  });

  it("moves what a removed boundary holds to the boundary's parent", () => {
    const next = removeC4Element(shop, 'shop');
    expect(element(next, 'web').parent).toBe('company');
    expect(element(next, 'database').parent).toBe('company');
    expect(element(next, 'web').position).toEqual({ x: 0, y: 200 });
    expect(element(removeC4Element(next, 'company'), 'web')).not.toHaveProperty('parent');
    expect(next.relations).toEqual(shop.relations);
    readable(next);
  });

  it('puts nothing into itself when a boundary of a circle is removed', () => {
    const circle = parseC4Diagram(`kind: c4-diagram
version: 1
name: A
elements:
  - { id: a, type: boundary, name: A, parent: b }
  - { id: b, type: boundary, name: B, parent: a }
  - { id: s, type: boundary, name: S, parent: s }
  - { id: c, name: C, parent: s }
`);
    expect(element(removeC4Element(circle, 'a'), 'b')).not.toHaveProperty('parent');
    expect(element(removeC4Element(circle, 's'), 'c')).not.toHaveProperty('parent');
  });

  it('sets the parent of one element and keeps its position', () => {
    const next = setC4Parent(shop, 'payments', 'company');
    expect(element(next, 'payments')).toMatchObject({
      parent: 'company',
      position: { x: 700, y: 40 },
    });
    expect(element(setC4Parent(next, 'payments', undefined), 'payments')).not.toHaveProperty(
      'parent',
    );
    expect(setC4Parent(shop, 'web', 'shop')).toBe(shop);
    expect(setC4Parent(shop, 'payments', undefined)).toBe(shop);
    expect(setC4Parent(shop, 'payments', 'web')).toBe(shop);
    expect(setC4Parent(shop, 'company', 'shop')).toBe(shop);
    expect(setC4Parent(shop, 'shop', 'shop')).toBe(shop);
    expect(setC4Parent(shop, 'nothing', 'shop')).toBe(shop);
  });

  it('sets the parent of several elements; what lies in one of them stays there', () => {
    const next = setC4Parent(shop, ['customer', 'shop', 'web'], undefined);
    expect(element(next, 'shop')).not.toHaveProperty('parent');
    expect(element(next, 'web').parent).toBe('shop');
    const both = setC4Parent(shop, ['customer', 'payments'], 'shop');
    expect([element(both, 'customer').parent, element(both, 'payments').parent]).toEqual([
      'shop',
      'shop',
    ]);
    // All or none.
    expect(setC4Parent(shop, ['customer', 'company'], 'shop')).toBe(shop);
    expect(ids(allowedC4Parents(shop, ['customer', 'shop']))).toEqual(['company']);
    expect(allowedC4Parents(shop, [])).toEqual([]);
  });

  it('takes the position of a boundary that gets something to hold', () => {
    const empty = addC4Element(shop, { name: 'Ops', type: 'boundary', position: { x: 1, y: 2 } });
    const next = setC4Parent(empty, 'payments', 'ops');
    expect(element(next, 'ops')).not.toHaveProperty('position');
    readable(next);
  });
});

describe('arranging C4 elements', () => {
  it('aligns elements of one parent', () => {
    const next = alignC4Elements(shop, ['web', 'database'], 'top', boxes);
    expect(element(next, 'web').position).toEqual({ x: 0, y: 200 });
    expect(element(next, 'database').position).toEqual({ x: 300, y: 200 });
  });

  it('moves what a boundary holds with it', () => {
    const next = alignC4Elements(shop, ['company', 'payments'], 'top', boxes);
    const top = boxes(next);
    expect(top.get('company')!.y).toBe(top.get('payments')!.y);
    expect(element(next, 'database').position!.y - element(next, 'web').position!.y).toBe(60);
    expect(element(next, 'company')).not.toHaveProperty('position');
    readable(next);
  });

  it('distributes three elements', () => {
    let d = addC4Element(shop, { name: 'A', position: { x: 800, y: 0 } });
    d = addC4Element(d, { name: 'B', position: { x: 1200, y: 0 } });
    const next = distributeC4Elements(d, ['payments', 'a', 'b'], 'across', boxes);
    expect(element(next, 'a').position).toEqual({ x: 950, y: 0 });
    expect(distributeC4Elements(d, ['a', 'b'], 'across', boxes)).toBe(d);
  });

  it('stores where everything else is drawn, too', () => {
    const d = addC4Element(shop, { name: 'Free' });
    const next = alignC4Elements(d, ['customer', 'payments'], 'top', boxes);
    expect(element(next, 'free').position).toEqual({ x: 0, y: 1000 });
  });

  it('changes nothing for too few, for different parents or for what is aligned', () => {
    expect(alignC4Elements(shop, ['web'], 'top', boxes)).toBe(shop);
    expect(alignC4Elements(shop, ['web', 'payments'], 'top', boxes)).toBe(shop);
    expect(alignC4Elements(shop, ['shop', 'web'], 'top', boxes)).toBe(shop);
    const once = alignC4Elements(shop, ['web', 'database'], 'top', boxes);
    expect(alignC4Elements(once, ['web', 'database'], 'top', boxes)).toBe(once);
  });
});

describe('edits of C4 relations and of the diagram', () => {
  it('adds a relation with an id made from the names', () => {
    const next = addC4Relation(shop, { from: 'customer', to: 'payments', technology: '' });
    expect(next.relations.at(-1)).toStrictEqual({
      id: 'customer-payment-provider',
      from: 'customer',
      to: 'payments',
    });
    expect(addC4Relation(shop, { from: 'customer', to: 'shop' })).toBe(shop);
    expect(addC4Relation(shop, { from: 'nothing', to: 'web' })).toBe(shop);
  });

  it('changes a relation without making its ends wrong', () => {
    const next = changeC4Relation(shop, 'orders', { to: 'payments', text: undefined });
    expect(next.relations[0]).toEqual({
      id: 'orders',
      from: 'customer',
      to: 'payments',
      technology: 'HTTPS',
    });
    expect(changeC4Relation(shop, 'orders', { to: 'shop' })).toBe(shop);
    expect(changeC4Relation(shop, 'orders', { from: 'nothing' })).toBe(shop);
    expect(changeC4Relation(shop, 'orders', { from: '', text: 'Orders goods' })).toBe(shop);
    const broken = { ...shop, relations: [{ id: 'r', from: 'x', to: 'y' }] };
    expect(changeC4Relation(broken, 'r', { from: 'web' }).relations[0]).toMatchObject({
      from: 'web',
      to: 'y',
    });
  });

  it('moves and removes a relation', () => {
    expect(ids(moveC4Relation(shop, 'pays', 0).relations)).toEqual(['pays', 'orders', 'stores']);
    expect(moveC4Relation(shop, 'pays', 3)).toBe(shop);
    expect(ids(removeC4Relation(shop, 'pays').relations)).toEqual(['orders', 'stores']);
    expect(removeC4Relation(shop, 'nothing')).toBe(shop);
  });

  it('clears positions, and sets direction and spacing', () => {
    const cleared = clearC4Positions(shop);
    expect(cleared.elements.filter((e) => e.position)).toEqual([]);
    expect(clearC4Positions(cleared)).toBe(cleared);
    const set = setC4Spacing(setC4Direction(shop, 'left-right'), 'compact');
    expect(set).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setC4Direction(set, 'left-right')).toBe(set);
    expect(setC4Spacing(shop, undefined)).toBe(shop);
    expect(setC4Direction(set, undefined)).not.toHaveProperty('direction');
    expect(validateC4Diagram(set)).toEqual([]);
  });
});

describe('addC4Element and annotations', () => {
  it('gives a new element no id that a note or frame has or names', () => {
    const model = parseC4Diagram(
      'kind: c4-diagram\nversion: 1\nname: A\nannotations:\n  - {id: note, type: note, text: T, to: note-2}\n',
    );

    expect(addC4Element(model, { name: 'note' }).elements.map(({ id }) => id)).toEqual(['note-3']);
  });
});
