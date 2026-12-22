import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { DIRECTIONS, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  type Class,
  type ClassDiagram,
  classDiagramKind,
  layoutClassDiagram,
  parseClassDiagram,
  type Relation,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import { drawClassRelations, LABEL_REACH, type RelationText } from './relations';
import { textRoom } from './room';

const aClass = (id: string, fields: Partial<Class> = {}): Class => ({
  id,
  name: id,
  attributes: [],
  methods: [],
  ...fields,
});

const aDiagram = (fields: Partial<ClassDiagram>): ClassDiagram => ({
  ...classDiagramKind.create('A'),
  ...fields,
});

const aRelation = (fields: Partial<Relation> = {}): Relation => ({
  id: 'r',
  kind: 'association',
  from: 'a',
  to: 'b',
  label: 'unit price',
  multiplicity: { from: '0..*', to: '1..*' },
  ...fields,
});

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** How far a box is from a line of right angles; 0 when the line runs through or along it. */
const away = (box: Rect, points: readonly Point[]) =>
  Math.min(
    ...points.slice(1).map((b, i) => {
      const a = points[i]!;
      const dx = Math.max(0, box.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - box.x - box.width);
      const dy = Math.max(0, box.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - box.y - box.height);
      return Math.hypot(dx, dy);
    }),
  );

function drawn(diagram: ClassDiagram) {
  const layout = layoutClassDiagram(diagram);
  const cards = diagram.classes.map(({ id }) => layout.elements.get(id)!);
  const { relations, texts } = drawClassRelations(diagram, layout);
  const line = ({ relationId }: RelationText) =>
    relations.find(({ relation }) => relation.id === relationId)!.points;
  return { layout, cards, texts, line };
}

/** What is wrong: a text over a card or another one, or a label that is not on its line. */
function astray(diagram: ClassDiagram): string[] {
  const { cards, texts, line } = drawn(diagram);
  return texts.flatMap((text, i) => {
    const others = [...cards, ...texts.slice(i + 1).map(({ box }) => box)];
    const over = others.some((other) => overlap(text.box, other));
    const off = text.role === 'label' && away(text.box, line(text)) > 0;
    return [...(over ? [`${text.text} covers`] : []), ...(off ? [`${text.text} is off`] : [])];
  });
}

describe('the room between related classes', () => {
  const layouts = DIRECTIONS.flatMap((direction) =>
    SPACINGS.map((spacing) => ({ direction, spacing })),
  );

  it.each(layouts)('holds the texts of a relation, $direction and $spacing', (options) => {
    expect(
      astray(
        aDiagram({
          ...options,
          classes: [aClass('a'), aClass('b')],
          relations: [aRelation({ label: 'a rather long label of a relation' })],
        }),
      ),
    ).toEqual([]);
  });

  it.each(DIRECTIONS)('holds them between classes of two packages, %s', (direction) => {
    expect(
      astray(
        aDiagram({
          direction,
          packages: [
            { id: 'p', name: 'P' },
            { id: 'q', name: 'Q' },
          ],
          classes: [aClass('a', { package: 'p' }), aClass('b', { package: 'q' })],
          relations: [aRelation()],
        }),
      ),
    ).toEqual([]);
  });

  it.each(DIRECTIONS)('places a relation with a multiplicity and no label, %s', (direction) => {
    const { layout } = drawn(
      aDiagram({
        direction,
        classes: [aClass('a'), aClass('b')],
        relations: [
          aRelation({ label: undefined, multiplicity: { from: '1' } }),
          aRelation({ id: 's', from: 'b', to: 'a', multiplicity: undefined }),
        ],
      }),
    );
    for (const rect of layout.elements.values()) {
      expect(Object.values(rect).every(Number.isFinite)).toBe(true);
    }
  });

  it('holds them in the given size of a package', () => {
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'P', size: { width: 900, height: 120 } }],
      classes: [aClass('a', { package: 'p' }), aClass('b', { package: 'p' }), aClass('c')],
      relations: [aRelation()],
    });
    expect(astray(diagram)).toEqual([]);
    const { layout } = drawn(diagram);
    expect(layout.elements.get('p')).toMatchObject({ width: 900, height: 120 });
  });

  it.each([undefined, 'p'])('holds them beside a placed class (package %s)', (inPackage) => {
    expect(
      astray(
        aDiagram({
          packages: [{ id: 'p', name: 'P' }],
          classes: [
            aClass('a', { package: inPackage, position: { x: 0, y: 0 } }),
            aClass('b', { package: inPackage }),
          ],
          relations: [aRelation()],
        }),
      ),
    ).toEqual([]);
  });

  it('holds the sample', () => {
    const diagram = parseClassDiagram(sample);
    expect(astray(diagram)).toEqual([]);
    const { texts, line } = drawn(diagram);
    const label = texts.find(({ text }) => text === 'unit price')!;
    expect(away(label.box, line(label))).toBe(0);
  });

  it('is nothing for relations without texts', () => {
    expect(textRoom([aRelation({ label: undefined, multiplicity: undefined })])).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe('a label between stored positions that leave no room', () => {
  const between = (rows: number, labels: string[], characters = 1) => {
    const notes = Array.from({ length: rows }, () => 'n'.repeat(characters));
    // 24 px apart; a card is 160 px wide, or wider for long notes.
    const x = Math.max(160, characters * 8 + 24) + 24;
    return aDiagram({
      classes: [
        aClass('a', { position: { x: 0, y: 0 }, notes }),
        aClass('b', { position: { x, y: 0 }, notes }),
      ],
      relations: labels.map((label, i) =>
        aRelation({ id: `r${i}`, label, multiplicity: undefined }),
      ),
    });
  };

  it('reaches 240 pixels at most', () => {
    expect(LABEL_REACH).toBe(240);
  });

  // Cards of 104, 194 and 266 px.
  it.each([3, 8, 12])('stands beside its line, clear of the cards (%i rows)', (rows) => {
    const { cards, texts, line } = drawn(between(rows, ['unit price']));
    const [label] = texts;
    expect(cards.some((card) => overlap(label!.box, card))).toBe(false);
    expect(away(label!.box, line(label!))).toBeGreaterThan(0);
    expect(away(label!.box, line(label!))).toBeLessThanOrEqual(LABEL_REACH);
  });

  it.each([8, 12])('keeps two labels clear of the cards and each other (%i rows)', (rows) => {
    const { cards, texts, line } = drawn(between(rows, ['unit price', 'total price']));
    expect(texts).toHaveLength(2);
    expect(overlap(texts[0]!.box, texts[1]!.box)).toBe(false);
    for (const text of texts) {
      expect(cards.some((card) => overlap(text.box, card))).toBe(false);
      expect(away(text.box, line(text))).toBeLessThanOrEqual(LABEL_REACH);
    }
  });

  it('stays on its line when nothing within reach is clear', () => {
    const { texts, line } = drawn(between(40, ['unit price'], 60));
    expect(away(texts[0]!.box, line(texts[0]!))).toBe(0);
  });

  it('covers no other label when nothing within reach is clear', () => {
    const { texts, line } = drawn(between(40, ['unit price', 'total price'], 60));
    expect(overlap(texts[0]!.box, texts[1]!.box)).toBe(false);
    for (const text of texts) {
      expect(away(text.box, line(text))).toBeLessThanOrEqual(LABEL_REACH);
    }
  });
});
