// @vitest-environment jsdom
import {
  CARDINALITIES,
  drawErRelationships,
  ER_MARKERS,
  type ErDiagram,
  erDiagramKind,
  layoutErDiagram,
  parseErDiagram,
  renderErDiagramSvg,
} from '@gravionlabs/cartouche-er';
import { textSize } from '@gravionlabs/cartouche-drawing';
import { DIRECTIONS, type Rect, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { diagrams } from './testing-diagrams';
import organization from './testing/organization.er.yaml?raw';
import placed from './testing/placed.er.yaml?raw';
import shop from './testing/shop.er.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
}
declare const DOMParser: new () => {
  parseFromString(
    text: string,
    type: 'image/svg+xml',
  ): {
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const textsOf = (svg: string) => [...read(svg).querySelectorAll('text')].map((t) => t.textContent);
/** The lines of the relationships: the only paths right below the root that are not filled. */
const linesOf = (svg: string) =>
  [...read(svg).querySelectorAll('svg > path[fill="none"]')].map((path) => ({
    d: path.getAttribute('d')!,
    start: path.getAttribute('marker-start'),
    end: path.getAttribute('marker-end'),
    dashed: path.hasAttribute('stroke-dasharray'),
  }));

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every label and sign that lies over a card, and every two of them that cover each other. */
function collisions(diagram: ErDiagram): string[] {
  const layout = layoutErDiagram(diagram);
  const { signs, texts } = drawErRelationships(diagram, layout);
  const cards = diagram.entities.map((e) => ({ name: e.id, box: layout.elements.get(e.id)! }));
  const marks = [
    ...texts.map((t) => ({ name: `label ${t.relationshipId}`, box: t.box })),
    ...signs.map((box, i) => ({ name: `sign ${i}`, box })),
  ];
  const found: string[] = [];
  marks.forEach((mark, i) => {
    for (const other of [...cards, ...marks.slice(i + 1)]) {
      if (overlap(mark.box, other.box)) found.push(`${mark.name} on ${other.name}`);
    }
  });
  cards.forEach((card, i) => {
    for (const other of cards.slice(i + 1)) {
      if (overlap(card.box, other.box)) found.push(`${card.name} on ${other.name}`);
    }
  });
  return found;
}

const samples = { shop, organization, placed };

describe('renderErDiagramSvg', () => {
  it.each(
    Object.entries(samples).flatMap(([name, text]) =>
      (['light', 'dark'] as const).map((theme) => [name, theme, text] as const),
    ),
  )('draws %s in %s as stored', async (name, theme, text) => {
    const svg = renderErDiagramSvg(parseErDiagram(text), { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(`testing/__snapshots__/${name}-${theme}.svg`);
  });

  it.each(
    Object.entries(samples).flatMap(([name, text]) =>
      DIRECTIONS.filter((d) => name !== 'placed' || d === 'top-bottom').flatMap((direction) =>
        SPACINGS.map((spacing) => [name, direction, spacing, text] as const),
      ),
    ),
  )('keeps signs and labels of %s apart, %s, %s', (_, direction, spacing, text) => {
    expect(collisions({ ...parseErDiagram(text), direction, spacing })).toEqual([]);
  });

  const diagram = parseErDiagram(shop);

  it('draws the key first, with a line after it, marks, types and the sign of an optional one', () => {
    const order = diagram.entities.find(({ id }) => id === 'order')!;
    const svg = renderErDiagramSvg({ ...diagram, entities: [order], relationships: [] });
    expect(textsOf(svg)).toEqual(
      'Order|PK|id|uuid|placed_at|timestamp|FK|customer_id|uuid|FK|address_id?|uuid'.split('|'),
    );
    // One line under the name, one under the key.
    expect([...read(svg).querySelectorAll('svg > g > path[stroke]')]).toHaveLength(2);
  });

  it('marks key, foreign key and unique together', () => {
    const svg = renderErDiagramSvg({
      ...erDiagramKind.create('A'),
      entities: [
        {
          id: 'a',
          name: 'A',
          attributes: [{ name: 'x', type: '', key: true, foreign: true, unique: true }],
        },
      ],
    });
    expect(textsOf(svg)).toEqual(['A', 'PK FK U', 'x']);
  });

  it.each(CARDINALITIES)('puts the sign of %s at both ends', (cardinality) => {
    const [line] = linesOf(
      renderErDiagramSvg(
        {
          ...diagram,
          relationships: [
            {
              id: 'r',
              from: 'customer',
              to: 'order',
              cardinality: { from: cardinality, to: cardinality },
            },
          ],
        },
        { idPrefix: 'p-' },
      ),
    );
    expect(line).toMatchObject({
      start: `url(#p-er-${cardinality}-start)`,
      end: `url(#p-er-${cardinality}-end)`,
      dashed: true,
    });
    expect(ER_MARKERS[`${cardinality}-end`]).toBeDefined();
  });

  it('draws identifying relationships solid and the others dashed', () => {
    const lines = linesOf(renderErDiagramSvg(diagram));
    expect(lines.map(({ dashed }) => dashed)).toEqual(
      diagram.relationships.map((r) => !r.identifying),
    );
  });

  it('draws a relationship of an entity to itself as a loop outside its card', () => {
    const recursive = parseErDiagram(organization);
    const layout = layoutErDiagram(recursive);
    const card = layout.elements.get('employee')!;
    for (const id of ['manages', 'mentors']) {
      const route = layout.routes.get(id)!;
      expect(route).toHaveLength(5);
      expect(Math.max(...route.map(({ x }) => x))).toBeGreaterThan(card.x + card.width);
      expect(Math.min(...route.map(({ y }) => y))).toBeLessThan(card.y);
    }
  });

  it('keeps given positions and leaves out a relationship to an unknown entity', () => {
    const model = parseErDiagram(placed);
    const layout = layoutErDiagram(model);
    expect(layout.elements.get('book')).toMatchObject({ x: 320, y: 200 });
    expect(layout.elements.has('lost')).toBe(false);
    expect(linesOf(renderErDiagramSvg(model))).toHaveLength(2);
  });

  it('has the name, the text alternative and ids with the prefix', () => {
    const svg = renderErDiagramSvg(diagram, { idPrefix: 'p-' });
    const document = read(svg);
    expect(document.querySelector('title')).toMatchObject({ id: 'p-title', textContent: 'Shop' });
    expect(document.querySelector('desc')!.textContent).toBe(
      'What a shop keeps about its orders. 5 entities and 5 relationships.',
    );
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(ids.filter((id) => !id.startsWith('p-'))).toEqual([]);
  });

  it('draws an empty diagram', () => {
    expect(renderErDiagramSvg(erDiagramKind.create('A'))).toContain('viewBox="0 0 48 48"');
  });

  it('draws any diagram, the same every time, also with cards on top of each other', () => {
    const stacked = diagrams.map((d) => ({
      ...d,
      entities: d.entities.map((e, i) => (i < 2 ? { ...e, position: { x: 0, y: 0 } } : e)),
    }));
    fc.assert(
      fc.property(fc.oneof(diagrams, stacked), (model) => {
        const svg = renderErDiagramSvg(model);
        expect(read(svg).querySelector('parsererror')).toBeNull();
        expect(renderErDiagramSvg(model)).toBe(svg);
      }),
      { numRuns: 200 },
    );
    // 200 drawings, each read back: room for a runner several times slower.
  }, 30_000);
});

describe('an entity with a CJK name', () => {
  // Longer than the narrowest card takes: every character is one em of the 13 px of the name.
  const name = '订单服务管理中心'.repeat(3);

  it('is drawn with a card that the name fits into', () => {
    const svg = read(
      renderErDiagramSvg({
        ...erDiagramKind.create('A'),
        entities: [{ id: 'a', name, attributes: [] }],
      }),
    );
    const [card] = svg.querySelectorAll('g rect');
    const width = Number(card!.getAttribute('width'));
    const drawn = [...svg.querySelectorAll('text')].find((t) => t.textContent === name)!;
    expect(width).toBeGreaterThanOrEqual(
      Array.from(name).length * Number(drawn.getAttribute('font-size')),
    );
    expect(width).toBeGreaterThanOrEqual(textSize(name).width);
  });
});

describe('drawing of relationships with bends', () => {
  const draw = (to: string, relationships: string[]) => {
    const model = parseErDiagram(`kind: er-diagram
version: 1
name: Bent
entities:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 0, y: 300 } }
relationships:
${relationships
  .map(
    (bends, i) =>
      `  - { id: r${i}, from: a, to: ${to}, label: has, cardinality: { from: one, to: many }${bends} }`,
  )
  .join('\n')}
`);
    const layout = layoutErDiagram(model);
    return { model, layout, ...drawErRelationships(model, layout) };
  };

  it('leads the line over them at right angles, from card to card', () => {
    const { layout, relationships } = draw('b', [
      ', bends: [{ x: 400, y: 20 }, { x: 400, y: 320 }]',
    ]);
    const [a, b] = ['a', 'b'].map((id) => layout.elements.get(id)!);

    expect(relationships[0]!.points).toEqual([
      { x: a!.x + a!.width, y: 20 },
      { x: 400, y: 20 },
      { x: 400, y: 320 },
      { x: b!.x + b!.width, y: 320 },
    ]);
  });

  it('gives the relationship and the picture the room of the bends', () => {
    const { model, layout } = draw('b', [', bends: [{ x: 400, y: -200 }, { x: -300, y: 700 }]']);
    const [left, top, width, height] = read(renderErDiagramSvg(model))
      .querySelector('svg')!
      .getAttribute('viewBox')!
      .split(' ')
      .map(Number);

    for (const { x, y, width: w, height: h } of [
      layout.elements.get('r0')!,
      layout.bounds,
      { x: left!, y: top!, width: width!, height: height! },
    ]) {
      expect(x).toBeLessThanOrEqual(-300);
      expect(y).toBeLessThanOrEqual(-200);
      expect(x + w).toBeGreaterThanOrEqual(400);
      expect(y + h).toBeGreaterThanOrEqual(700);
    }
  });

  it.each([
    [[', bends: [{ x: 400, y: 20 }, { x: 400, y: 320 }]']],
    [[', bends: [{ x: 30, y: 150 }]']],
    // Both lines would leave the card at the same spot.
    [[', bends: [{ x: 400, y: 20 }]', ', bends: [{ x: 500, y: 20 }]']],
    [[', bends: [{ x: 40, y: 150 }]', '']],
  ])('keeps signs and labels clear of the cards and of each other: %j', (relationships) => {
    const { model, signs } = draw('b', relationships);

    expect(signs).toHaveLength(2 * relationships.length);
    expect(collisions(model)).toEqual([]);
  });

  it('draws a relationship of an entity to itself as its usual loop', () => {
    const { relationships, layout } = draw('a', [', bends: [{ x: 400, y: 20 }]']);
    const plain = draw('a', ['']);

    expect(relationships[0]!.points).toEqual(plain.relationships[0]!.points);
    expect(layout.bounds).toEqual(plain.layout.bounds);
  });

  it.each([1e16, 1e300])('draws them far off, at %s too', (at) => {
    const { relationships } = draw('b', [`, bends: [{ x: 200, y: 500 }, { x: ${at}, y: ${-at} }]`]);

    expect(Math.min(...relationships[0]!.points.map(({ y }) => y))).toBe(-at);
  });

  it('leaves them out of Mermaid and PlantUML', async () => {
    const bent = draw('b', [', bends: [{ x: 400, y: 20 }]']).model;
    const plain = draw('b', ['']).model;
    for (const id of ['mermaid', 'plantuml']) {
      const exporter = erDiagramKind.exporters.find((e) => e.id === id)!;
      expect(await exporter.export(bent, { baseName: 'x' })).toEqual(
        await exporter.export(plain, { baseName: 'x' }),
      );
    }
  });
});
