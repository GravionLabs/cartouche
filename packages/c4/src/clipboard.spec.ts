import {
  copyC4Elements,
  parseC4Diagram,
  pasteC4Elements,
  serializeC4Diagram,
  validateC4Diagram,
} from '@gravionlabs/cartouche-c4';
import { overlaps } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { shop } from './testing-diagrams-shop';
import { boxes } from './testing-layout';

describe('copying a part of a C4 diagram', () => {
  it('takes a boundary with what it holds and the relations between them', () => {
    const copy = copyC4Elements(shop, ['shop'], boxes)!;
    expect(copy.elements.map((e) => [e.id, e.parent])).toEqual([
      ['shop', undefined],
      ['web', 'shop'],
      ['database', 'shop'],
    ]);
    expect(copy.relations.map((r) => r.id)).toEqual(['stores']);
    expect(parseC4Diagram(serializeC4Diagram(copy))).toEqual(copy);
    expect(copyC4Elements(shop, ['orders'], boxes)).toBeUndefined();
  });

  it('pastes beside the originals under new readable ids, in the same boundary', () => {
    const { diagram, ids, idOf } = pasteC4Elements(
      shop,
      copyC4Elements(shop, ['shop'], boxes)!,
      boxes,
    );
    expect(ids).toEqual(['shop-2', 'web-app', 'database-2', 'web-app-database']);
    expect(idOf.get('shop')).toBe('shop-2');
    expect(idOf.get('stores')).toBe('web-app-database');
    expect(diagram.elements.slice(0, shop.elements.length)).toEqual(shop.elements);
    const added = diagram.elements.find((e) => e.id === 'web-app')!;
    expect(added).toMatchObject({ parent: 'shop-2', technology: 'Angular', color: 'blue' });
    expect(diagram.elements.find((e) => e.id === 'shop-2')!.parent).toBe('company');
    expect(diagram.relations.at(-1)).toMatchObject({
      from: 'web-app',
      to: 'database-2',
      text: 'Reads and writes',
    });
    const rects = boxes(diagram);
    expect(overlaps(rects.get('shop-2')!, rects.get('shop')!)).toBe(false);
    expect(validateC4Diagram(diagram).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('pastes into another diagram around the middle, and twice', () => {
    const empty = parseC4Diagram('kind: c4-diagram\nversion: 1\nname: Other\n');
    const copy = copyC4Elements(shop, ['customer', 'payments'], boxes)!;
    const once = pasteC4Elements(empty, copy, boxes, { x: 500, y: 500 });
    expect(once.ids).toEqual(['customer', 'payment-provider']);
    expect(once.diagram.elements[0]!.position).toEqual({ x: 100, y: 450 });
    const twice = pasteC4Elements(once.diagram, copy, boxes, { x: 500, y: 500 });
    expect(twice.ids).toEqual(['customer-2', 'payment-provider-2']);
  });

  it('pastes nothing of an empty copy', () => {
    const empty = { ...shop, elements: [], relations: [] };
    expect(pasteC4Elements(shop, empty, boxes)).toEqual({
      diagram: shop,
      ids: [],
      idOf: new Map(),
    });
  });
});
