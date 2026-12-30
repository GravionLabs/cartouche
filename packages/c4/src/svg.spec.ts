// @vitest-environment jsdom
import {
  C4_CARD,
  type C4Diagram,
  c4DiagramKind,
  type C4Element,
  c4Size,
  layoutC4Diagram,
  lookOf,
  parseC4Diagram,
  renderC4DiagramSvg,
} from '@gravionlabs/cartouche-c4';
import { DIRECTIONS, type Point, type Rect, SPACINGS } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import container from '../../../testdata/c4-diagram/container.c4.yaml?raw';
import context from '../../../testdata/c4-diagram/context.c4.yaml?raw';
import placed from '../../../testdata/c4-diagram/placed.c4.yaml?raw';
import { diagrams } from './testing-diagrams';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelectorAll(selector: string): Iterable<Element>;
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
const textsIn = (svg: string) =>
  [...read(svg).querySelectorAll('text')].map((text) => text.textContent);
/** The parts right below the root that draw an element: cards and frames. */
const groupsIn = (svg: string) => [...read(svg).querySelectorAll('svg > g')];
const groupOf = (svg: string, name: string) =>
  groupsIn(svg).find((group) =>
    [...group.querySelectorAll('text')].some((text) => text.textContent === name),
  )!;
const count = (group: Element, selector: string) => [...group.querySelectorAll(selector)].length;

const element = (id: string, fields: Partial<C4Element> = {}): C4Element => ({
  id,
  type: 'system',
  name: id,
  ...fields,
});
const aDiagram = (fields: Partial<C4Diagram>): C4Diagram => ({
  ...c4DiagramKind.create('A'),
  ...fields,
});

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** Every label and legend that lies over a card, a heading or another label, and cards over cards. */
function collisions(diagram: C4Diagram): string[] {
  const layout = layoutC4Diagram(diagram);
  const holders = new Set(diagram.elements.map(({ parent }) => parent));
  const cards = diagram.elements.map((e) => {
    const box = layout.elements.get(e.id)!;
    return {
      name: e.id,
      holds: holders.has(e.id),
      box: holders.has(e.id) ? { ...box, height: c4Size(e, true).height } : box,
    };
  });
  const marks = [
    ...layout.labels.map((label) => ({ name: `label ${label.linkId}`, box: label.box })),
    ...(layout.legend ? [{ name: 'legend', box: layout.legend.box }] : []),
  ];
  const found: string[] = [];
  marks.forEach((mark, i) => {
    for (const other of [...cards, ...marks.slice(i + 1)]) {
      if (overlap(mark.box, other.box)) found.push(`${mark.name} on ${other.name}`);
    }
  });
  const leaves = cards.filter(({ holds }) => !holds);
  leaves.forEach((card, i) => {
    for (const other of leaves.slice(i + 1)) {
      if (overlap(card.box, other.box)) found.push(`${card.name} on ${other.name}`);
    }
  });
  return found;
}

const samples = { context, container, placed };

describe.each(Object.entries(samples))('the sample %s', (name, text) => {
  const diagram = parseC4Diagram(text);
  const layout = layoutC4Diagram(diagram);

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderC4DiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(`../../../testdata/c4-diagram/${name}.${theme}.svg`);
  });

  it('has everything inside its bounds', () => {
    const boxes = [
      ...layout.elements.values(),
      ...layout.labels.map(({ box }) => box),
      layout.legend!.box,
    ];
    expect(boxes.filter((box) => !inside(box, layout.bounds))).toEqual([]);
    expect([...layout.elements.values()].filter((box) => overlap(box, layout.legend!.box))).toEqual(
      [],
    );
  });

  it('keeps each label nearer to its own line than to any other', () => {
    /** From the middle of a label to the nearest point of a line of right angles. */
    const distance = ({ x, y, width, height }: Rect, points: readonly Point[]) =>
      Math.min(
        ...points.slice(1).map((to, i) => {
          const from = points[i]!;
          const nearest = (at: number, a: number, b: number) =>
            Math.max(Math.min(a, b), Math.min(at, Math.max(a, b)));
          const [cx, cy] = [x + width / 2, y + height / 2];
          return Math.hypot(cx - nearest(cx, from.x, to.x), cy - nearest(cy, from.y, to.y));
        }),
      );
    const astray = layout.labels.filter(({ linkId, box }) => {
      const own = distance(box, layout.routes.get(linkId)!);
      return [...layout.routes].some(([id, line]) => id !== linkId && distance(box, line) < own);
    });
    expect(astray.map(({ linkId }) => linkId)).toEqual([]);
  });

  it.each(
    DIRECTIONS.flatMap((direction) => SPACINGS.map((spacing) => [direction, spacing] as const)),
  )('keeps labels and legend off the cards and each other, %s, %s', (direction, spacing) => {
    expect(collisions({ ...diagram, direction, spacing })).toEqual([]);
  });
});

describe('layoutC4Diagram', () => {
  it.each([
    ['top-bottom', 'y', 1],
    ['bottom-top', 'y', -1],
    ['left-right', 'x', 1],
    ['right-left', 'x', -1],
  ] as const)('places elements in the direction, %s', (direction, axis, sign) => {
    const { elements } = layoutC4Diagram(
      aDiagram({
        direction,
        elements: [element('a'), element('b')],
        relations: [{ id: 'r', from: 'a', to: 'b' }],
      }),
    );
    expect(sign * elements.get('a')![axis]).toBeLessThan(sign * elements.get('b')![axis]);
  });

  it('places elements in the spacing of the diagram', () => {
    const at = (spacing: 'compact' | 'spacious') => {
      const { elements } = layoutC4Diagram(
        aDiagram({
          spacing,
          elements: [element('a'), element('b')],
          relations: [{ id: 'r', from: 'a', to: 'b' }],
        }),
      );
      return elements.get('b')!.y - elements.get('a')!.y;
    };
    expect(at('spacious')).toBeGreaterThan(at('compact'));
  });

  it('keeps given positions, and takes a boundary from what it holds', () => {
    const diagram = parseC4Diagram(placed);
    const { elements } = layoutC4Diagram(diagram);
    const moved = diagram.elements.filter(({ id, position }) => {
      const { x, y } = elements.get(id)!;
      return position && (x !== position.x || y !== position.y);
    });
    expect(moved).toEqual([]);
    const shop = elements.get('shop')!;
    const held = ['web', 'database', 'jobs'].map((id) => elements.get(id)!);
    expect(held.filter((box) => !inside(box, shop))).toEqual([]);
    expect(shop.x).toBe(Math.min(...held.map(({ x }) => x)) - 40);
    expect(shop.y + shop.height).toBe(Math.max(...held.map((b) => b.y + b.height)) + 40);
  });

  it('draws a relation of an element to itself as a loop, and none to an unknown one', () => {
    const { elements, routes } = layoutC4Diagram(parseC4Diagram(placed));
    const card = elements.get('database')!;
    const loop = routes.get('cleans')!;
    expect(loop).toHaveLength(5);
    expect(Math.max(...loop.map(({ x }) => x))).toBeGreaterThan(card.x + card.width);
    expect(routes.has('lost')).toBe(false);
    expect(routes.size).toBe(5);
  });

  it('ends a line on the lid of a database, not above it', () => {
    const { elements, routes } = layoutC4Diagram(
      aDiagram({
        elements: [
          element('a', { position: { x: 0, y: 0 } }),
          element('d', { type: 'container', shape: 'database', position: { x: 0, y: 300 } }),
        ],
        relations: [
          { id: 'r', from: 'a', to: 'd' },
          { id: 's', from: 'd', to: 'd' },
        ],
      }),
    );
    const top = elements.get('d')!.y;
    // At the middle of the lid it is at the top, further out below it.
    expect(routes.get('s')!.at(-1)!.y).toBeGreaterThan(top);
    expect(routes.get('s')!.at(-1)!.y).toBeLessThan(top + C4_CARD.lid);
    expect(routes.get('r')!.at(-1)!.y).toBeCloseTo(top);
  });
});

describe('renderC4DiagramSvg', () => {
  const diagram = parseC4Diagram(container);
  const svg = renderC4DiagramSvg(diagram);

  it('shows name, type, technology and description on a card', () => {
    const group = groupOf(svg, 'Web app');
    expect([...group.querySelectorAll('text')].map((t) => t.textContent)).toEqual([
      'Web app',
      '[Container: Angular]',
      'Where customers order.',
    ]);
  });

  it('draws each look in a way of its own', () => {
    const looks = diagram.elements.map((e) => lookOf(e, e.id === 'shop'));
    expect(new Set(looks)).toEqual(
      new Set(['person', 'boundary', 'application', 'database', 'queue', 'system']),
    );
    const marks = (name: string) => {
      const group = groupOf(svg, name);
      return ['rect', 'path', 'circle'].map((selector) => count(group, selector));
    };
    // Person: a card and a figure. Application: a card with a title bar and three dots.
    expect(marks('Mailer')).toEqual([1, 1, 3]);
    // Database and queue: an outline and the rim of its end.
    expect(marks('Database')).toEqual([0, 2, 0]);
    expect(marks('Order events')).toEqual([0, 2, 0]);
    expect(groupOf(svg, 'Database').querySelectorAll('path')).not.toEqual(
      groupOf(svg, 'Order events').querySelectorAll('path'),
    );
    // External: the outline twice.
    expect(marks('Customer')).toEqual([2, 1, 1]);
    expect(marks('Payment provider')).toEqual([2, 0, 0]);
    const dashed = [...groupOf(svg, 'Shop').querySelectorAll('rect')].map((r) =>
      r.getAttribute('stroke-dasharray'),
    );
    expect(dashed).toEqual(['12 6']);
  });

  it('labels a relation with its text and its technology below, and puts an arrow at to', () => {
    const texts = textsIn(svg);
    expect(texts.slice(texts.indexOf('Orders goods')).slice(0, 2)).toEqual([
      'Orders goods',
      '[HTTPS]',
    ]);
    expect(svg.match(/marker-end="url\(#c4-arrow\)"/g)).toHaveLength(diagram.relations.length);
    expect(svg).not.toContain('marker-start');
  });

  it.each([
    [
      container,
      [
        'Person',
        'Software system',
        'Container: application',
        'Container: database',
        'Container: queue',
        'Boundary',
        'External element',
      ],
    ],
    [context, ['Person', 'Software system', 'External element']],
  ])('explains in the legend what the diagram uses, and nothing else', (text, expected) => {
    const model = parseC4Diagram(text);
    expect(layoutC4Diagram(model).legend!.entries.map((entry) => entry.text)).toEqual(expected);
    const texts = textsIn(renderC4DiagramSvg(model));
    expect(texts.slice(texts.lastIndexOf('Legend') + 1)).toEqual(expected);
  });

  it('wraps long texts, so that a card stays narrow', () => {
    const long = element('a', { description: `${'word '.repeat(30)}${'x'.repeat(60)}` });
    expect(c4Size(long).width).toBeLessThanOrEqual(26 * 8 + 2 * C4_CARD.paddingX);
    const all = textsIn(renderC4DiagramSvg(aDiagram({ elements: [long] }))).join('');
    expect(all.match(/x/g)).toHaveLength(60);
  });

  it('has the name, the text alternative and ids with the prefix, in both themes', () => {
    const dark = c4DiagramKind.svg(diagram, { theme: 'dark', idPrefix: 'one-' });
    const document = read(dark);
    expect([...document.querySelectorAll('[id]')].map(({ id }) => id)).toEqual([
      'one-title',
      'one-desc',
      'one-c4-arrow',
    ]);
    expect(dark).toContain('marker-end="url(#one-c4-arrow)"');
    expect(dark).toContain('fill="#1b1b1f"');
    expect(document.querySelector('desc')!.textContent).toBe(
      '1 person, 1 software system, 5 containers and 6 relations in 1 boundary. ' +
        'In Shop: Web app, Order service, Database, Order events and Mailer. ' +
        'External: Customer and Payment provider. ' +
        'Customer uses Web app: Orders goods (HTTPS). ' +
        'Web app uses Order service: Calls (JSON over HTTPS). ' +
        'Order service uses Database: Reads and writes orders (SQL). ' +
        'Order service uses Order events: Publishes (AMQP). ' +
        'Order events uses Mailer: Delivers events. Order service uses Payment provider: Charges.',
    );
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const escaped = renderC4DiagramSvg(aDiagram({ name, elements: [element('a', { name })] }));
    expect(escaped).not.toContain('<script>');
    expect(read(escaped).querySelector('parsererror')).toBeNull();
    const empty = renderC4DiagramSvg(c4DiagramKind.create('A'));
    expect(empty).toContain('viewBox="0 0 48 48"');
    expect(empty).toContain('An empty C4 diagram.');
    expect(empty).not.toContain('Legend');
  });

  it('draws any diagram, the same every time, also with circles of parents', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        const first = renderC4DiagramSvg(model);
        expect(read(first).querySelector('parsererror')).toBeNull();
        expect(renderC4DiagramSvg(model)).toBe(first);
      }),
      { numRuns: 100 },
    );
  }, 30_000);
});

/** Elements `a` and `b` in `g`, joined by the line `l`. */
const ANNOTATED_ELEMENTS =
  'kind: c4-diagram\nversion: 1\nname: A\nelements:\n  - id: g\n    type: boundary\n    name: Group\n  - id: a\n    name: A\n    parent: g\n  - id: b\n    name: B\n    parent: g\nrelations:\n  - id: l\n    from: a\n    to: b\n    text: goes\n';
const NOTES =
  'annotations:\n  - id: on-element\n    type: note\n    text: About A\n    to: a\n  - id: on-line\n    type: note\n    text: About the line\n    to: l\n    color: red\n  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

describe('renderC4DiagramSvg and annotations', () => {
  it('draws the notes with their lines and the frames', () => {
    const svg = renderC4DiagramSvg(parseC4Diagram(ANNOTATED_ELEMENTS + NOTES));

    for (const text of ['About A', 'About the line', 'Phase 1']) expect(svg).toContain(`>${text}<`);
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(2);
    expect(svg).toContain('2 notes and 1 frame.');
  });

  it('places a note without a position on no element, label or other note', () => {
    const { elements, labels, annotations } = layoutC4Diagram(
      parseC4Diagram(ANNOTATED_ELEMENTS + NOTES),
    );
    const notes = [...annotations!.notes.values()];
    const others = [...['a', 'b'].map((id) => elements.get(id)!), ...labels.map(({ box }) => box)];

    notes.forEach((note, i) => {
      for (const other of [...others, ...notes.slice(i + 1)]) {
        const apart =
          note.x >= other.x + other.width ||
          other.x >= note.x + note.width ||
          note.y >= other.y + other.height ||
          other.y >= note.y + note.height;
        expect(apart).toBe(true);
      }
    });
  });

  it('draws a note of a diagram without elements', () => {
    const model = parseC4Diagram(
      'kind: c4-diagram\nversion: 1\nname: A\nannotations:\n  - {id: n, type: note, text: Alone}\n',
    );

    expect(renderC4DiagramSvg(model)).toContain('>Alone<');
  });

  it('keeps the legend below the notes, also below one with a position', () => {
    const placed = '  - {id: far, type: note, text: Far, position: {x: 0, y: 900}}\n';
    const { elements, legend, bounds } = layoutC4Diagram(
      parseC4Diagram(ANNOTATED_ELEMENTS + NOTES + placed),
    );

    for (const id of ['on-element', 'on-line', 'both', 'far']) {
      const { y, height } = elements.get(id)!;
      expect(y + height).toBeLessThan(legend!.box.y);
    }
    expect(legend!.box.y + legend!.box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  });
});
