// @vitest-environment jsdom
import {
  type ErDiagram,
  erDiagramKind,
  parseErDiagram,
  renderErDiagramDiffSvg,
  renderErDiagramSvg,
} from '@gravionlabs/cartouche-er';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { diagrams } from './testing-diagrams';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): Iterable<Element>;
}
declare const DOMParser: new () => {
  parseFromString(text: string, type: 'image/svg+xml'): Element;
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const all = (svg: string, selector: string) => [...read(svg).querySelectorAll(selector)];
/** The card that names it. */
const groupOf = (svg: string, name: string) =>
  all(svg, 'svg > g').find((g) =>
    [...g.querySelectorAll('text')].some((text) => text.textContent === name),
  )!;
const marksOf = (element: Element) =>
  [...element.querySelectorAll('[class^="mark-"]')].map((rect) => rect.getAttribute('class'));
const boxOf = (svg: string, name: string) => {
  const rect = groupOf(svg, name).querySelector('rect')!;
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((a) =>
    Number(rect.getAttribute(a)),
  );
  return { x: x!, y: y!, width: width!, height: height! };
};
const apart = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content);
/** The lines of the relationships. */
const linesOf = (svg: string) => all(svg, 'svg > path[fill="none"]');

const diagram = (body: string) =>
  parseErDiagram(`kind: er-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`entities:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
    attributes:
      - { name: total, type: integer }
      - { name: note, type: text }
  - id: cart
    name: Cart
    attributes: []
    position: { x: 700, y: 0 }
  - id: customer
    name: Customer
    attributes: []
    position: { x: 0, y: 300 }
relationships:
  - { id: holds, from: customer, to: cart, label: holds, cardinality: { from: one, to: many } }
  - { id: places, from: customer, to: order, cardinality: { from: one, to: many } }
`);
const NEW = diagram(`entities:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
    attributes:
      - { name: total, type: money }
      - { name: paid, type: boolean }
  - id: customer
    name: Customer
    color: blue
    attributes: []
    position: { x: 0, y: 300 }
  - id: invoice
    name: Invoice
    attributes: []
relationships:
  - { id: places, from: customer, to: order, cardinality: { from: one, to: zero-or-many } }
  - { id: bills, from: invoice, to: order, label: bills, cardinality: { from: one, to: one } }
`);

/** The same diagram in other objects, as two files give it. */
const copyOf = (model: ErDiagram) => erDiagramKind.parse(erDiagramKind.serialize(model)).model;

describe('renderErDiagramDiffSvg', () => {
  const svg = renderErDiagramDiffSvg(OLD, NEW);

  it('marks what was added, removed and changed, and mutes the rest', () => {
    expect(marksOf(groupOf(svg, 'Invoice'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Cart'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Customer'))).toEqual(['mark-changed']);
    expect(textOf(svg, 'Order')!.getAttribute('fill')).toBe('#67676c');
  });

  it('marks the single attribute of an entity', () => {
    expect(marksOf(groupOf(svg, 'Order'))).toEqual(['mark-changed', 'mark-removed', 'mark-added']);
    expect(textOf(svg, 'note')).toBeDefined();
    expect(textOf(svg, 'total')!.getAttribute('fill')).toBe('#3c3c43');
  });

  it('marks the lines, with signs of the color of the mark', () => {
    const lines = linesOf(svg).map((path) => [
      path.getAttribute('marker-end'),
      path.getAttribute('stroke-dasharray'),
    ]);

    expect(lines).toEqual([
      ['url(#removed-er-many-end)', '3 3'],
      ['url(#changed-er-zero-or-many-end)', '6 4'],
      ['url(#added-er-one-end)', '6 4'],
    ]);
    expect(svg).toContain('id="removed-er-many-end"');
  });

  it('gives every mark a sign, dashes what is removed and has a legend', () => {
    const signs = all(svg, 'g[class^="sign-"]');
    // Without that of the legend.
    const count = (mark: string) =>
      signs.filter((s) => s.getAttribute('class') === `sign-${mark}`).length - 1;

    // A card, an attribute and a relationship of each.
    expect([count('added'), count('removed'), count('changed')]).toEqual([3, 3, 3]);
    for (const rect of all(svg, '.mark-removed')) {
      expect(rect.getAttribute('stroke-dasharray')).toBe('3 3');
    }
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
  });

  it('lets a removed entity stand where it was', () => {
    expect(boxOf(svg, 'Cart')).toMatchObject({ x: 700, y: 0 });
  });

  it('places a removed entity anew when a new one stands where it was', () => {
    const one = (id: string, name: string) =>
      diagram(
        `entities:\n  - { id: ${id}, name: ${name}, attributes: [], position: { x: 0, y: 0 } }\n`,
      );

    const covered = renderErDiagramDiffSvg(one('a', 'Old'), one('b', 'New'));

    expect(apart(boxOf(covered, 'Old'), boxOf(covered, 'New'))).toBe(true);
  });

  it.each([
    ['below', '{ x: 0, y: 80 }'],
    ['beside', '{ x: 170, y: 0 }'],
  ])('makes room for removed attributes of a card with another one %s it', (_, position) => {
    const two = (names: readonly string[]) =>
      diagram(`entities:
  - id: a
    name: Aaa
    position: { x: 0, y: 0 }
    attributes:
${names.map((name) => `      - { name: ${name}, type: text }`).join('\n')}
  - { id: b, name: Bbb, attributes: [], position: ${position} }
`);
    const long = 'a'.repeat(40);

    const grown = renderErDiagramDiffSvg(two(['f1', 'f2', 'f3', long]), two(['f1']));

    expect(apart(boxOf(grown, 'Aaa'), boxOf(grown, 'Bbb'))).toBe(true);
    expect(marksOf(groupOf(grown, 'Bbb'))).toEqual([]);
  });

  it('keeps apart a removed element and another with its id', () => {
    const reused = renderErDiagramDiffSvg(
      diagram(`entities:
  - { id: x, name: Gone, attributes: [] }
  - { id: y, name: Kept, attributes: [] }
relationships:
  - { id: r, from: x, to: y, cardinality: { from: one, to: one } }
`),
      diagram(`entities:
  - { id: y, name: Kept, attributes: [] }
relationships:
  - { id: x, from: y, to: y, cardinality: { from: one, to: one } }
`),
    );

    expect(marksOf(groupOf(reused, 'Gone'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(reused, 'Kept'))).toEqual([]);
    expect(linesOf(reused)).toHaveLength(2);
  });

  it('sums up the changes and describes the new state in its text alternative', () => {
    const desc = read(svg).querySelector('desc')!.textContent!;

    expect(desc).toMatch(/^\d+ changes: removed entity "Cart"; added entity "Invoice"; /);
    expect(desc).toContain('changed attribute "Order.total"');
    expect(desc).toContain('3 entities and 2 relationships');
  });

  it('is the plain diagram without a difference', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        expect(renderErDiagramDiffSvg(model, copyOf(model))).toBe(renderErDiagramSvg(model));
      }),
      { numRuns: 30 },
    );
    expect(erDiagramKind.diffSvg!(NEW, NEW, { theme: 'dark' })).toBe(
      renderErDiagramSvg(NEW, { theme: 'dark' }),
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderErDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `testing/__snapshots__/diff-${theme}.svg`,
    );
  });
});

describe('a removed note with a position', () => {
  it('leads to the removed element and gives up its place to what is new', () => {
    const header = 'kind: er-diagram\nversion: 1\nname: A\n';
    const old = parseErDiagram(
      `${header}entities:\n  - { id: a, name: Gone, position: { x: 600, y: 0 } }\nannotations:\n  - { id: n, type: note, text: About, to: a, position: { x: 0, y: 0 } }\n`,
    );
    const now = parseErDiagram(
      `${header}entities:\n  - { id: b, name: Fresh, position: { x: 0, y: 0 } }\n`,
    );
    const svg = renderErDiagramDiffSvg(old, now);
    /** The corner of the card that has this text. */
    const corner = (text: string) => {
      const before = svg.slice(0, svg.indexOf(`>${text}<`));
      const card = before.slice(before.lastIndexOf('<g'));
      return /<rect x="([^"]+)" y="([^"]+)"/.exec(card)!.slice(1).join(' ');
    };

    expect(svg).toContain('class="mark-removed"');
    expect(corner('About')).not.toBe(corner('Fresh'));
  });
});

describe('the bends in the picture of a comparison', () => {
  const state = (entities: string, relationships = '') =>
    diagram(`entities:\n${entities}${relationships && `relationships:\n${relationships}`}`);
  const two = (x: number) => `  - { id: a, name: A, position: { x: ${x}, y: 0 } }
  - { id: b, name: B, position: { x: ${x}, y: 400 } }
`;
  const relationship = (id: string, x: number) =>
    `  - { id: ${id}, from: a, to: b, cardinality: { from: one, to: many }, bends: [{ x: ${x}, y: 200 }] }\n`;
  /** Whether a line passes this x, which only a bend leads it to. */
  const passes = (svg: string, x: number) =>
    linesOf(svg).some((path) => new RegExp(`\\b${x}\\b`).test(path.getAttribute('d') ?? ''));

  it('are those of the removed and of the added relationship', () => {
    const svg = renderErDiagramDiffSvg(
      state(two(0), relationship('old', 611)),
      state(two(0), relationship('new', 733)),
    );

    expect(passes(svg, 611)).toBe(true);
    expect(passes(svg, 733)).toBe(true);
  });

  it('move with a removed relationship whose entities moved together', () => {
    const svg = renderErDiagramDiffSvg(state(two(0), relationship('old', 611)), state(two(1000)));

    expect(passes(svg, 1611)).toBe(true);
    expect(passes(svg, 611)).toBe(false);
  });

  it('move with a kept relationship whose entities a removed one pushes aside', () => {
    const entities = '  - { id: a, name: A }\n  - { id: b, name: B }\n';
    const gone = '  - { id: gone, name: Gone, position: { x: 500, y: 0 } }\n';
    const now = state(entities, relationship('r', 611));

    const svg = renderErDiagramDiffSvg(state(entities + gone, relationship('r', 611)), now);

    const by = boxOf(svg, 'A').x - boxOf(renderErDiagramSvg(now), 'A').x;
    expect(by).toBeGreaterThan(500);
    expect(passes(svg, 611 + by)).toBe(true);
    expect(passes(svg, 611)).toBe(false);
  });

  it('move on when a card grown by its removed attributes makes room, and keep the mark', () => {
    const grown = (attributes: number, label: string) => {
      const list = Array.from({ length: attributes }, (_, i) => `{ name: f${i}, type: text }`);
      return state(
        `  - { id: top, name: Top, position: { x: 0, y: 0 }, attributes: [${list.join(', ')}] }
  - { id: a, name: A, position: { x: 0, y: 150 } }
  - { id: b, name: B, position: { x: 0, y: 350 } }
`,
        relationship('r', 611).replace('id: r', `id: r, label: ${label}`),
      );
    };

    const svg = renderErDiagramDiffSvg(grown(20, 'old'), grown(0, 'new'));

    const by = boxOf(svg, 'A').y - 150;
    expect(by).toBeGreaterThan(0);
    const [line] = linesOf(svg);
    expect(line!.getAttribute('d')).toContain(`Q611 ${200 + by} `);
    // A changed line is drawn thicker than any other.
    expect(line!.getAttribute('stroke-width')).toBe('2');
  });
});
