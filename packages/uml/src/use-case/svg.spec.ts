// @vitest-environment jsdom
import {
  actorFigure,
  drawUseCaseRelations,
  layoutUseCaseDiagram,
  parseUseCaseDiagram,
  renderUseCaseDiagramSvg,
  type UseCaseDiagram,
  useCaseDiagramKind,
  type UseCaseElement,
  useCaseLines,
  type UseCaseRelation,
  useCaseSize,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import library from '../../../../testdata/use-case-diagram/library.uml.yaml?raw';
import placed from '../../../../testdata/use-case-diagram/placed.uml.yaml?raw';
import shop from '../../../../testdata/use-case-diagram/shop.uml.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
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

const element = (id: string, fields: Partial<UseCaseElement> = {}): UseCaseElement => ({
  id,
  type: 'use-case',
  name: id,
  ...fields,
});
const actor = (id: string, fields: Partial<UseCaseElement> = {}) =>
  element(id, { type: 'actor', ...fields });
const system = (id: string, fields: Partial<UseCaseElement> = {}) =>
  element(id, { type: 'system', ...fields });
const relation = (
  from: string,
  to: string,
  kind: UseCaseRelation['kind'] = 'association',
): UseCaseRelation => ({ id: `${from}-${to}`, kind, from, to });
const aDiagram = (fields: Partial<UseCaseDiagram>): UseCaseDiagram => ({
  ...useCaseDiagramKind.create('A'),
  ...fields,
});

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** 1 on the outline of the ellipse in a box, less inside of it. */
const onEllipse = ({ x, y }: { x: number; y: number }, box: Box) =>
  Math.hypot((x - box.x) / (box.width / 2) - 1, (y - box.y) / (box.height / 2) - 1);
/** Whether a point is on the border of a box. */
const onBorder = ({ x, y }: { x: number; y: number }, box: Box) =>
  x >= box.x - 0.01 &&
  x <= box.x + box.width + 0.01 &&
  y >= box.y - 0.01 &&
  y <= box.y + box.height + 0.01 &&
  [x - box.x, x - box.x - box.width, y - box.y, y - box.y - box.height].some(
    (d) => Math.abs(d) < 0.01,
  );

/** The generalizations whose triangle lies under the name or stereotype of an actor. */
function coveredTriangles(diagram: UseCaseDiagram): string[] {
  const svg = renderUseCaseDiagramSvg(diagram);
  // The backgrounds of the rows below the figures.
  const rows = [...read(svg).querySelectorAll('g > path + rect, g > text + rect')].map((e) => {
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((a) =>
      Number(e.getAttribute(a)),
    );
    return { x: x!, y: y!, width: width!, height: height! };
  });
  const { relations } = drawUseCaseRelations(diagram, layoutUseCaseDiagram(diagram));
  return relations.flatMap(({ relation: r, points }) => {
    if (r.kind !== 'generalization') return [];
    const [from, to] = [points.at(-2)!, points.at(-1)!];
    const length = Math.hypot(from.x - to.x, from.y - to.y);
    const back = { x: (from.x - to.x) / length, y: (from.y - to.y) / length };
    // Points all over the triangle, which is 14 long and 12 wide.
    const covered = Array.from({ length: 14 }, (_, i) => i + 1).some((far) =>
      [-1, -0.5, 0, 0.5, 1].some((side) => {
        const x = to.x + back.x * far - back.y * side * far * (6 / 14);
        const y = to.y + back.y * far + back.x * side * far * (6 / 14);
        return rows.some(
          (b) =>
            x > b.x + 0.1 && x < b.x + b.width - 0.1 && y > b.y + 0.1 && y < b.y + b.height - 0.1,
        );
      }),
    );
    return covered ? [r.id] : [];
  });
}

const samples = Object.entries({ shop, library, placed });

describe.each(samples)('the sample %s', (name, text) => {
  const diagram = parseUseCaseDiagram(text);
  const layout = layoutUseCaseDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const holders = new Set(diagram.elements.map(({ parent }) => parent));
  const drawing = drawUseCaseRelations(diagram, layout);
  /** What no text may cover: ellipses, actors with their names, headings of systems. */
  const taken = diagram.elements.map((e) =>
    holders.has(e.id) ? { ...rect(e.id), height: useCaseSize(e, true).height } : rect(e.id),
  );

  /** Whether a point is on what of an element a line ends at. */
  const endsOn = (point: { x: number; y: number }, id: string): boolean => {
    const { type } = diagram.elements.find((e) => e.id === id)!;
    if (type === 'use-case') return Math.abs(onEllipse(point, rect(id)) - 1) < 0.01;
    if (type !== 'actor') return onBorder(point, rect(id));
    // Or outside of the name, where that would else cover the end of the line.
    const box = rect(id);
    return onBorder(point, actorFigure(box)) || point.y > actorFigure(box).y;
  };

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderUseCaseDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/use-case-diagram/${name}.${theme}.svg`,
    );
  });

  it('keeps given positions, and encloses use cases in their system', () => {
    const moved = diagram.elements.filter(
      (e) => e.position && (rect(e.id).x !== e.position.x || rect(e.id).y !== e.position.y),
    );
    const outside = diagram.elements.filter((e) => e.parent && !inside(rect(e.id), rect(e.parent)));
    expect([moved, outside]).toEqual([[], []]);
  });

  it('ends lines on the ellipses, figures and frames', () => {
    expect(drawing.relations).toHaveLength(diagram.relations.length);
    const off = drawing.relations.flatMap(({ relation: r, points }) =>
      (
        [
          [r.from, points[0]!],
          [r.to, points.at(-1)!],
        ] as const
      ).flatMap(([id, point]) => (endsOn(point, id) ? [] : [`${r.id} at ${id}`])),
    );
    expect(off).toEqual([]);
  });

  it('covers no triangle with the name of an actor', () => {
    expect(coveredTriangles(diagram)).toEqual([]);
  });

  it('keeps every text off the elements and off the other texts', () => {
    const over = drawing.texts.flatMap((label, i) =>
      [...taken, ...drawing.texts.slice(i + 1).map(({ box }) => box)]
        .filter((other) => overlap(label.box, other))
        .map(() => label.relationId),
    );
    expect(over).toEqual([]);
  });

  it('puts no element over another one that does not hold it', () => {
    const over = diagram.elements.flatMap((a, i) =>
      diagram.elements
        .slice(i + 1)
        .filter((b) => a.parent !== b.id && b.parent !== a.id && overlap(rect(a.id), rect(b.id)))
        .map((b) => `${a.id} over ${b.id}`),
    );
    expect(over).toEqual([]);
  });
});

describe('layoutUseCaseDiagram', () => {
  const chain = {
    elements: [element('a'), element('b')],
    relations: [relation('a', 'b', 'include')],
  };

  it.each([
    [undefined, 'x', 1],
    ['left-right', 'x', 1],
    ['right-left', 'x', -1],
    ['top-bottom', 'y', 1],
    ['bottom-top', 'y', -1],
  ] as const)('goes in the direction %s', (direction, axis, sign) => {
    const { elements } = layoutUseCaseDiagram(
      aDiagram({
        ...(direction ? { direction } : {}),
        elements: [...chain.elements, actor('first'), actor('last')],
        relations: [...chain.relations, relation('first', 'a'), relation('b', 'last')],
      }),
    );
    const [first, a, b, last] = ['first', 'a', 'b', 'last'].map(
      (id) => sign * elements.get(id)![axis],
    );
    expect(first).toBeLessThan(a!);
    expect(a).toBeLessThan(b!);
    expect(b).toBeLessThan(last!);
  });

  it('places elements in the spacing of the diagram', () => {
    const at = (spacing: 'compact' | 'spacious') => {
      const { elements } = layoutUseCaseDiagram(
        aDiagram({ spacing, elements: [...chain.elements, actor('u')], relations: [] }),
      );
      return elements.get('a')!.x - elements.get('u')!.x;
    };
    expect(at('spacious')).toBeGreaterThan(at('compact'));
  });

  it.each(['left-right', 'right-left', 'top-bottom', 'bottom-top'] as const)(
    'puts actors outside of every system, level with what they take part in, %s',
    (direction) => {
      const names = ['a', 'b', 'c', 'd', 'e', 'f'];
      const { elements } = layoutUseCaseDiagram(
        aDiagram({
          direction,
          elements: [
            system('one'),
            system('two'),
            ...names.map((id, i) => element(id, { parent: i < 3 ? 'one' : 'two' })),
            ...names.map((id) => actor(`user-${id}`)),
          ],
          relations: names.map((id) => relation(`user-${id}`, id)),
        }),
      );
      const rects = [...elements].filter(([id]) => id.startsWith('user-') && !id.includes('-', 5));
      const over = rects.flatMap(([id, rect]) =>
        ['one', 'two', ...rects.map(([other]) => other)]
          .filter((other) => other !== id && overlap(rect, elements.get(other)!))
          .map((other) => `${id} over ${other}`),
      );
      expect(over).toEqual([]);
      // In the order of their use cases.
      const axis = direction.startsWith('l') || direction.startsWith('r') ? 'y' : 'x';
      const order = (ids: readonly string[]) =>
        [...ids].sort((a, b) => elements.get(a)![axis] - elements.get(b)![axis]);
      expect(order(names.map((id) => `user-${id}`))).toEqual(
        order(names).map((id) => `user-${id}`),
      );
    },
  );

  it('puts an actor on the side where its line runs through no use case', () => {
    const { elements } = layoutUseCaseDiagram(
      aDiagram({
        elements: [element('a'), element('b'), element('c'), actor('first'), actor('last')],
        relations: [
          relation('a', 'b', 'include'),
          relation('b', 'c', 'include'),
          relation('first', 'a'),
          relation('last', 'c'),
          relation('last', 'b'),
        ],
      }),
    );
    expect(elements.get('first')!.x).toBeLessThan(elements.get('a')!.x);
    expect(elements.get('last')!.x).toBeGreaterThan(elements.get('c')!.x);
  });

  it('draws a level line between a use case and the system it lies in', () => {
    const diagram = aDiagram({
      elements: [system('s'), element('a', { parent: 's' })],
      relations: [relation('a', 's'), { ...relation('s', 'a'), id: 'back' }],
    });
    const layout = layoutUseCaseDiagram(diagram);
    const [there, back] = [...layout.routes.values()];
    const frame = layout.elements.get('s')!;
    expect(there![0]!.y).toBe(there![1]!.y);
    expect(onEllipse(there![0]!, layout.elements.get('a')!)).toBeCloseTo(1);
    expect(onBorder(there![1]!, frame)).toBe(true);
    expect(onBorder(back![0]!, frame)).toBe(true);
    expect(back![0]!.y).not.toBe(there![0]!.y);
  });

  it('keeps free actors off actors with a position', () => {
    const diagram = aDiagram({
      elements: [element('a'), actor('put', { position: { x: -130, y: -10 } }), actor('free')],
      relations: [relation('free', 'a')],
    });
    const { elements } = layoutUseCaseDiagram(diagram);
    expect(overlap(elements.get('free')!, elements.get('put')!)).toBe(false);
    expect(elements.get('free')!.x).toBeLessThan(elements.get('put')!.x);
  });

  it('keeps free actors off each other where one moves further out', () => {
    const { elements } = layoutUseCaseDiagram(
      aDiagram({
        elements: [
          element('buy', { name: 'Buy', position: { x: 0, y: 0 } }),
          actor('admin', { name: 'Admin', position: { x: -175, y: 0 } }),
          actor('customer', { name: 'Customer' }),
          actor('member', { name: 'Member' }),
        ],
        relations: [relation('customer', 'buy'), relation('member', 'customer', 'generalization')],
      }),
    );
    const [admin, customer, member] = ['admin', 'customer', 'member'].map((id) =>
      elements.get(id)!,
    );
    expect(overlap(customer!, admin!)).toBe(false);
    expect(overlap(member!, customer!)).toBe(false);
    expect(member!.x + member!.width).toBeLessThan(customer!.x);
  });

  it('keeps the triangle at an actor clear of its name, in the automatic layout', () => {
    const diagram = aDiagram({
      elements: [
        actor('customer', { name: 'Customer' }),
        actor('member', { name: 'Member' }),
        element('browse'),
        element('order'),
        element('review'),
      ],
      relations: [
        relation('customer', 'browse'),
        relation('customer', 'order'),
        relation('member', 'review'),
        relation('member', 'customer', 'generalization'),
      ],
    });
    expect(coveredTriangles(diagram)).toEqual([]);
  });

  it.each([-200, -60, 0, 60, 200])(
    'keeps the triangle clear of the name of a general actor above, %s to the side',
    (x) => {
      const diagram = aDiagram({
        elements: [
          actor('general', { name: 'A long name', stereotype: 'system', position: { x: 0, y: 0 } }),
          actor('special', { position: { x, y: 160 } }),
        ],
        relations: [relation('special', 'general', 'generalization')],
      });
      expect(coveredTriangles(diagram)).toEqual([]);
    },
  );

  it('places actors without anything beside them', () => {
    const { elements } = layoutUseCaseDiagram(
      aDiagram({
        elements: [actor('a'), actor('b')],
        relations: [relation('a', 'b', 'generalization')],
      }),
    );
    expect(overlap(elements.get('a')!, elements.get('b')!)).toBe(false);
  });

  it('opens a diagram with what the format does not check', () => {
    const diagram = aDiagram({
      elements: [
        system('s', { parent: 's' }),
        actor('u', { parent: 's' }),
        element('a', { parent: 'u' }),
        element('b', { parent: 'gone' }),
        actor('v'),
      ],
      relations: [
        relation('u', 'v', 'generalization'),
        relation('v', 'u', 'generalization'),
        relation('u', 'u'),
        relation('a', 'gone'),
      ],
    });
    const svg = renderUseCaseDiagramSvg(diagram);
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(layoutUseCaseDiagram(diagram).routes.size).toBe(3);
    expect(svg).not.toContain('NaN');
  });
});

describe('useCaseSize', () => {
  it('breaks a long name between words, and the ellipse holds the lines', () => {
    expect(useCaseLines('Send a reminder about an overdue book')).toEqual([
      'Send a reminder',
      'about an overdue',
      'book',
    ]);
    expect(useCaseLines('one\ntwo')).toEqual(['one', 'two']);
    const size = useCaseSize(element('a', { name: 'Send a reminder about an overdue book' }));
    // The corner of the box of the text lies in the ellipse.
    expect(Math.hypot((16 * 8) / size.width, (3 * 18) / size.height)).toBeLessThan(1);
  });
});

describe('renderUseCaseDiagramSvg', () => {
  it('draws figures, ellipses, frames and the four kinds of lines', () => {
    const svg = renderUseCaseDiagramSvg(parseUseCaseDiagram(library));
    expect(textsIn(svg)).toEqual(
      expect.arrayContaining([
        '«system»',
        'Mail server',
        'about an overdue',
        'Lending',
        'Archive',
        '«extend»',
        'too late',
        'mails',
      ]),
    );
    expect(svg.match(/<ellipse /g)).toHaveLength(4);
    expect(svg.match(/scale\(2\)/g)).toHaveLength(4);
    expect(svg.match(/use-case-triangle\)/g)).toHaveLength(1);
    expect(svg.match(/use-case-arrow\)/g)).toHaveLength(1);
    expect(svg.match(/stroke-dasharray="6 4"/g)).toHaveLength(1);
    expect(renderUseCaseDiagramSvg(parseUseCaseDiagram(shop))).toContain('«include»');
  });

  it('says in the text alternative who takes part in what and what lies in which system', () => {
    const svg = renderUseCaseDiagramSvg(parseUseCaseDiagram(shop));
    expect(read(svg).querySelector('desc')?.textContent).toBe(
      '3 actors, 4 use cases and 5 relations in 1 system. ' +
        'In Web shop: Place an order, Pay and Redeem a coupon. ' +
        'Customer takes part in Place an order. Bank takes part in Pay. ' +
        'Place an order includes Pay. Redeem a coupon extends Place an order. ' +
        'Member is a special case of Customer.',
    );
  });

  it('puts every id behind the prefix', () => {
    const svg = useCaseDiagramKind.svg(parseUseCaseDiagram(shop), {
      theme: 'dark',
      idPrefix: 'one-',
    });
    const ids = [...read(svg).querySelectorAll('[id]')].map((e) => e.id);
    expect(ids).toEqual(['one-title', 'one-desc', 'one-use-case-arrow', 'one-use-case-triangle']);
    expect(svg).toContain('marker-end="url(#one-use-case-triangle)"');
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const svg = renderUseCaseDiagramSvg(
      aDiagram({ name, elements: [actor('a', { name, stereotype: name })] }),
    );
    expect(svg).not.toContain('<script>');
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(renderUseCaseDiagramSvg(useCaseDiagramKind.create('A'))).toContain(
      'An empty use case diagram.',
    );
  });
});
