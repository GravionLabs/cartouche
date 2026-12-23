// @vitest-environment jsdom
import {
  type ComponentDiagram,
  type ComponentElement,
  componentDiagramKind,
  componentSize,
  type ComponentRelation,
  drawComponentRelations,
  interfaceCircle,
  layoutComponentDiagram,
  parseComponentDiagram,
  renderComponentDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import placed from '../../../../testdata/component-diagram/placed.uml.yaml?raw';
import shared from '../../../../testdata/component-diagram/shared.uml.yaml?raw';
import shop from '../../../../testdata/component-diagram/shop.uml.yaml?raw';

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
const linesIn = (svg: string) => [...read(svg).querySelectorAll('svg > path[stroke-width]')];

const element = (id: string, fields: Partial<ComponentElement> = {}): ComponentElement => ({
  id,
  type: 'component',
  name: id,
  ...fields,
});
const anInterface = (id: string, fields: Partial<ComponentElement> = {}) =>
  element(id, { type: 'interface', ...fields });
const relation = (
  from: string,
  to: string,
  kind: ComponentRelation['kind'] = 'depends-on',
): ComponentRelation => ({ id: `${from}-${to}`, kind, from, to });
const aDiagram = (fields: Partial<ComponentDiagram>): ComponentDiagram => ({
  ...componentDiagramKind.create('A'),
  ...fields,
});

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** The room of each straight piece of a line. */
const pieces = (points: readonly { x: number; y: number }[]): Box[] =>
  points.slice(1).map((to, i) => {
    const from = points[i]!;
    return {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      width: Math.abs(to.x - from.x) || 0.1,
      height: Math.abs(to.y - from.y) || 0.1,
    };
  });

const samples = Object.entries({ shop, shared, placed });

describe.each(samples)('the sample %s', (name, text) => {
  const diagram = parseComponentDiagram(text);
  const layout = layoutComponentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const holders = new Set(diagram.elements.map(({ parent }) => parent));
  const circles = diagram.elements.filter((e) => e.type === 'interface');
  const drawing = drawComponentRelations(diagram, layout);
  /** What no text may cover: cards, headings, and interfaces with their names. */
  const cards = diagram.elements.map((e) =>
    holders.has(e.id) ? { ...rect(e.id), height: componentSize(e, true).height } : rect(e.id),
  );

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderComponentDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/component-diagram/${name}.${theme}.svg`,
    );
  });

  it('keeps given positions, and encloses elements in their holder', () => {
    const moved = diagram.elements.filter(
      (e) => e.position && (rect(e.id).x !== e.position.x || rect(e.id).y !== e.position.y),
    );
    const outside = diagram.elements.filter((e) => e.parent && !inside(rect(e.id), rect(e.parent)));
    expect([moved, outside]).toEqual([[], []]);
  });

  it('draws every relation, clear of the cards and names it does not join', () => {
    expect(drawing.relations).toHaveLength(diagram.relations.length);
    const crossed = drawing.relations.flatMap(({ relation: r, points }) =>
      diagram.elements
        .filter((e) => !holders.has(e.id) && e.id !== r.from && e.id !== r.to)
        .filter((e) => pieces(points).some((piece) => overlap(rect(e.id), piece)))
        .map((e) => `${r.id} across ${e.id}`),
    );
    expect(crossed).toEqual([]);
  });

  it('ends lines on the circles and half circles, not at the names', () => {
    for (const { relation: r, points } of drawing.relations) {
      for (const [id, point, radius] of [
        [r.from, points[0]!, 12],
        [r.to, points.at(-1)!, r.kind === 'requires' ? 17 : 12],
      ] as const) {
        if (!circles.some((c) => c.id === id)) continue;
        const center = interfaceCircle(rect(id));
        expect(Math.hypot(point.x - center.x, point.y - center.y)).toBeCloseTo(radius);
        const names = { ...rect(id), y: rect(id).y + 34, height: rect(id).height - 34 };
        expect(pieces(points).some((piece) => overlap(names, piece))).toBe(false);
      }
    }
  });

  it('tells apart the lines at one interface', () => {
    const ends = drawing.relations.flatMap(({ relation: r, points }) =>
      circles.some((c) => c.id === r.to) ? [JSON.stringify([r.to, points.at(-1)])] : [],
    );
    expect(new Set(ends).size).toBe(ends.length);
  });

  it('draws one half circle per required interface', () => {
    const required = new Set(
      diagram.relations.filter((r) => r.kind === 'requires').map((r) => r.to),
    );
    expect(drawing.sockets.map((s) => s.interfaceId).sort()).toEqual([...required].sort());
  });

  it('keeps labels off the cards, the headings and each other', () => {
    const over = drawing.texts.flatMap((label, i) =>
      [...cards, ...drawing.texts.slice(i + 1).map(({ box }) => box)]
        .filter((other) => overlap(label.box, other))
        .map(() => label.relationId),
    );
    expect(over).toEqual([]);
  });
});

describe('layoutComponentDiagram', () => {
  it.each([
    ['top-bottom', 'y', 1],
    ['bottom-top', 'y', -1],
    ['left-right', 'x', 1],
    ['right-left', 'x', -1],
  ] as const)(
    'places an interface between who requires and who provides it, %s',
    (direction, axis, sign) => {
      const { elements } = layoutComponentDiagram(
        aDiagram({
          direction,
          elements: [element('provider'), anInterface('i'), element('user')],
          relations: [relation('provider', 'i', 'provides'), relation('user', 'i', 'requires')],
        }),
      );
      const [user, i, provider] = ['user', 'i', 'provider'].map(
        (id) => sign * elements.get(id)![axis],
      );
      expect(user).toBeLessThan(i!);
      expect(i).toBeLessThan(provider!);
    },
  );

  it('places elements in the spacing of the diagram', () => {
    const at = (spacing: 'compact' | 'spacious') => {
      const { elements } = layoutComponentDiagram(
        aDiagram({
          spacing,
          elements: [element('a'), element('b')],
          relations: [relation('a', 'b')],
        }),
      );
      return elements.get('b')!.y - elements.get('a')!.y;
    };
    expect(at('spacious')).toBeGreaterThan(at('compact'));
  });

  it('draws relations between an element and its holder, and of an element to itself', () => {
    const diagram = aDiagram({
      elements: [element('h'), anInterface('i', { parent: 'h' })],
      relations: [relation('h', 'i', 'requires'), relation('i', 'h'), relation('h', 'h')],
    });
    const { relations, sockets } = drawComponentRelations(diagram, layoutComponentDiagram(diagram));
    expect(relations.map(({ points }) => points.length)).toEqual([2, 2, 5]);
    expect(sockets).toHaveLength(1);
  });

  it('opens a diagram with what the format does not check', () => {
    const diagram = aDiagram({
      elements: [
        anInterface('i'),
        element('a', { parent: 'i' }),
        element('b', { parent: 'c' }),
        element('c', { parent: 'b' }),
        anInterface('j'),
      ],
      relations: [relation('j', 'j'), relation('j', 'b', 'requires'), relation('a', 'gone')],
    });
    const svg = renderComponentDiagramSvg(diagram);
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(layoutComponentDiagram(diagram).routes.size).toBe(2);
  });
});

describe('renderComponentDiagramSvg', () => {
  it('draws the symbols, stereotypes, circles, half circles and kinds of lines', () => {
    const svg = renderComponentDiagramSvg(parseComponentDiagram(shop));
    expect(textsIn(svg)).toEqual(
      expect.arrayContaining([
        'Frontend',
        'Reports',
        '«service»',
        'Orders',
        'Payments',
        'places orders',
      ]),
    );
    expect(svg.match(/<circle /g)).toHaveLength(2);
    expect(svg.match(/A17 17 0 0 1 /g)).toHaveLength(2);
    expect(svg.match(/marker-end=/g)).toHaveLength(4);
    expect(svg.match(/stroke-dasharray="6 4"/g)).toHaveLength(4);
    expect(linesIn(svg).length).toBeGreaterThan(8);
  });

  it('says in the text alternative what lies in what and who shares which interface', () => {
    const svg = renderComponentDiagramSvg(parseComponentDiagram(shop));
    expect(read(svg).querySelector('desc')?.textContent).toBe(
      'The parts of a web shop. 6 components, 2 interfaces and 8 relations in 3 packages. ' +
        'In Frontend: Web shop. In Backend: Orders and Ordering. In Orders: Cart and Checkout. ' +
        'Orders provides Ordering. Web shop requires Ordering. Orders requires Payments. ' +
        'Payment provider provides Payments. Orders depends on Order store. ' +
        'Checkout depends on Cart. Cart depends on Orders. Reports depends on Order store.',
    );
  });

  it('puts every id behind the prefix', () => {
    const svg = componentDiagramKind.svg(parseComponentDiagram(shop), {
      theme: 'dark',
      idPrefix: 'one-',
    });
    const ids = [...read(svg).querySelectorAll('[id]')].map((e) => e.id);
    expect(ids).toEqual(['one-title', 'one-desc', 'one-component-arrow']);
    expect(svg).toContain('marker-end="url(#one-component-arrow)"');
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const svg = renderComponentDiagramSvg(
      aDiagram({ name, elements: [element('a', { name, stereotype: name })] }),
    );
    expect(svg).not.toContain('<script>');
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(renderComponentDiagramSvg(componentDiagramKind.create('A'))).toContain(
      'An empty component diagram.',
    );
  });
});
