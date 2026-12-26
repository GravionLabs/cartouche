// @vitest-environment jsdom
import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  type DeploymentElement,
  deploymentSize,
  type DeploymentRelation,
  drawDeploymentRelations,
  layoutDeploymentDiagram,
  parseDeploymentDiagram,
  renderDeploymentDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import placed from '../../../../testdata/deployment-diagram/placed.uml.yaml?raw';
import shop from '../../../../testdata/deployment-diagram/shop.uml.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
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

const node = (id: string, fields: Partial<DeploymentElement> = {}): DeploymentElement => ({
  id,
  type: 'node',
  name: id,
  ...fields,
});
const artifact = (id: string, fields: Partial<DeploymentElement> = {}) =>
  node(id, { type: 'artifact', ...fields });
const path = (from: string, to: string): DeploymentRelation => ({
  id: `${from}-${to}`,
  kind: 'communication-path',
  from,
  to,
});
const aDiagram = (fields: Partial<DeploymentDiagram>): DeploymentDiagram => ({
  ...deploymentDiagramKind.create('A'),
  ...fields,
});

type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** The room of each straight piece of a line. */
const pieces = (points: readonly Point[]): Box[] =>
  points.slice(1).map((to, i) => {
    const from = points[i]!;
    return {
      x: Math.min(from.x, to.x),
      y: Math.min(from.y, to.y),
      width: Math.abs(to.x - from.x) || 0.1,
      height: Math.abs(to.y - from.y) || 0.1,
    };
  });

/** The relations of which straight pieces run on one another, closer than 4 px. */
function sharedStretches(
  relations: readonly { relation: DeploymentRelation; points: readonly Point[] }[],
): string[] {
  const onOneAnother = (a: Box, b: Box) =>
    (['x', 'y'] as const).some((across) => {
      const [along, thin, long] =
        across === 'x' ? (['y', 'width', 'height'] as const) : (['x', 'height', 'width'] as const);
      return (
        a[thin] < 1 &&
        b[thin] < 1 &&
        Math.abs(a[across] - b[across]) < 4 &&
        Math.min(a[along] + a[long], b[along] + b[long]) - Math.max(a[along], b[along]) > 1
      );
    });
  return relations.flatMap((one, i) =>
    relations
      .slice(i + 1)
      .filter((other) =>
        pieces(one.points).some((a) => pieces(other.points).some((b) => onOneAnother(a, b))),
      )
      .map((other) => `${one.relation.id} on ${other.relation.id}`),
  );
}

/** The corners of what is seen of an element: of a node the outline of its box, 10 deep. */
function outline(type: DeploymentElement['type'], { x, y, width, height }: Box): Point[] {
  const [right, bottom] = [x + width, y + height];
  const d = type === 'node' ? 10 : 0;
  return [
    { x, y: y + d },
    { x: x + d, y },
    { x: right, y },
    { x: right, y: bottom - d },
    { x: right - d, y: bottom },
    { x, y: bottom },
  ];
}

/** How far a point is from the outline. */
function distanceTo({ x, y }: Point, corners: readonly Point[]): number {
  return Math.min(
    ...corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const along = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
      const t = Math.max(0, Math.min(1, along));
      return Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
    }),
  );
}

const samples = Object.entries({ shop, placed });

describe.each(samples)('the sample %s', (name, text) => {
  const diagram = parseDeploymentDiagram(text);
  const layout = layoutDeploymentDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const byId = new Map(diagram.elements.map((e) => [e.id, e]));
  const holders = new Set(diagram.elements.map(({ parent }) => parent));
  const drawing = drawDeploymentRelations(diagram, layout);
  /** What no text may cover: cards and the headings of nodes. */
  const cards = diagram.elements.map((e) =>
    holders.has(e.id) ? { ...rect(e.id), height: deploymentSize(e, true).height } : rect(e.id),
  );

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderDeploymentDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/deployment-diagram/${name}.${theme}.svg`,
    );
  });

  it('keeps given positions, and encloses elements in their node', () => {
    const moved = diagram.elements.filter(
      (e) => e.position && (rect(e.id).x !== e.position.x || rect(e.id).y !== e.position.y),
    );
    const outside = diagram.elements.filter((e) => e.parent && !inside(rect(e.id), rect(e.parent)));
    expect([moved, outside]).toEqual([[], []]);
  });

  it('draws every relation, clear of the cards it does not join', () => {
    expect(drawing.relations).toHaveLength(diagram.relations.length);
    const crossed = drawing.relations.flatMap(({ relation: r, points }) =>
      diagram.elements
        .filter((e) => !holders.has(e.id) && e.id !== r.from && e.id !== r.to)
        .filter((e) => pieces(points).some((piece) => overlap(rect(e.id), piece)))
        .map((e) => `${r.id} across ${e.id}`),
    );
    expect(crossed).toEqual([]);
  });

  it('ends lines on the visible outlines', () => {
    for (const { relation: r, points } of drawing.relations) {
      for (const [id, point] of [
        [r.from, points[0]!],
        [r.to, points.at(-1)!],
      ] as const) {
        expect(distanceTo(point, outline(byId.get(id)!.type, rect(id)))).toBeCloseTo(0);
      }
    }
  });

  it('draws no two relations on one stretch', () => {
    expect(sharedStretches(drawing.relations)).toEqual([]);
  });

  it('keeps labels off the cards, the headings and each other', () => {
    expect(drawing.texts).toHaveLength(diagram.relations.filter((r) => r.label).length);
    const over = drawing.texts.flatMap((label, i) =>
      [...cards, ...drawing.texts.slice(i + 1).map(({ box }) => box)]
        .filter((other) => overlap(label.box, other))
        .map(() => label.relationId),
    );
    expect(over).toEqual([]);
  });
});

describe('layoutDeploymentDiagram', () => {
  it.each([
    ['top-bottom', 'y', 1],
    ['bottom-top', 'y', -1],
    ['left-right', 'x', 1],
    ['right-left', 'x', -1],
  ] as const)('places elements in the direction %s', (direction, axis, sign) => {
    const { elements } = layoutDeploymentDiagram(
      aDiagram({ direction, elements: [node('a'), node('b')], relations: [path('a', 'b')] }),
    );
    expect(sign * elements.get('a')![axis]).toBeLessThan(sign * elements.get('b')![axis]);
  });

  it('places elements in the spacing of the diagram', () => {
    const at = (spacing: 'compact' | 'spacious') => {
      const { elements } = layoutDeploymentDiagram(
        aDiagram({ spacing, elements: [node('a'), node('b')], relations: [path('a', 'b')] }),
      );
      return elements.get('b')!.y - elements.get('a')!.y;
    };
    expect(at('spacious')).toBeGreaterThan(at('compact'));
  });
});

describe('drawDeploymentRelations', () => {
  it('moves ends at the cut corners of a box onto its outline', () => {
    // Side by side, one so far below that the line between them meets the corners.
    const at = (y: number) =>
      aDiagram({
        elements: [node('a', { position: { x: 0, y: 0 } }), node('b', { position: { x: 300, y } })],
        relations: [path('a', 'b'), path('b', 'a')],
      });
    for (let y = -120; y <= 120; y += 5) {
      const diagram = at(y);
      const layout = layoutDeploymentDiagram(diagram);
      for (const { relation, points } of drawDeploymentRelations(diagram, layout).relations) {
        for (const [id, point] of [
          [relation.from, points[0]!],
          [relation.to, points.at(-1)!],
        ] as const) {
          expect(distanceTo(point, outline('node', layout.elements.get(id)!))).toBeCloseTo(0);
        }
      }
    }
  });

  it.each(['path first', 'dependency first'])(
    'moves a dependency and a path on one stretch apart, %s',
    (order) => {
      const relations: DeploymentRelation[] = [
        path('a', 'b'),
        { id: 'uses', kind: 'depends-on', from: 'x', to: 'y' },
      ];
      const diagram = aDiagram({
        elements: [
          node('a'),
          artifact('x', { parent: 'a' }),
          node('b'),
          artifact('y', { parent: 'b' }),
        ],
        relations: order === 'path first' ? relations : relations.reverse(),
      });
      const layout = layoutDeploymentDiagram(diagram);
      const drawn = drawDeploymentRelations(diagram, layout).relations;
      expect(sharedStretches(drawn)).toEqual([]);
      for (const { relation, points } of drawn) {
        for (const [id, point] of [
          [relation.from, points[0]!],
          [relation.to, points.at(-1)!],
        ] as const) {
          const type = id === 'a' || id === 'b' ? 'node' : 'artifact';
          expect(distanceTo(point, outline(type, layout.elements.get(id)!))).toBeCloseTo(0);
        }
      }
    },
  );

  it('keeps a label off the right side of the box of a node with others inside', () => {
    // Centered on its line, the label would end 7 px inside the right border of the node.
    const diagram = aDiagram({
      elements: [
        node('h'),
        artifact('a', { parent: 'h', position: { x: 0, y: 0 } }),
        artifact('b', { parent: 'h', position: { x: 0, y: 200 } }),
      ],
      relations: [{ id: 'r', kind: 'depends-on', from: 'a', to: 'b', label: 'x'.repeat(24) }],
    });
    const layout = layoutDeploymentDiagram(diagram);
    const { x, width } = layout.elements.get('h')!;
    const [label] = drawDeploymentRelations(diagram, layout).texts;
    expect(label!.box.x + label!.box.width).toBeLessThanOrEqual(x + width - 10);
  });

  it('draws relations between an element and its holder, and of an element to itself', () => {
    const diagram = aDiagram({
      elements: [node('h'), node('i', { parent: 'h' })],
      relations: [path('h', 'i'), path('i', 'h'), path('h', 'h')],
    });
    const { relations } = drawDeploymentRelations(diagram, layoutDeploymentDiagram(diagram));
    expect(relations.map(({ points }) => points.length)).toEqual([2, 2, 5]);
  });

  it('opens a diagram with what the format does not check', () => {
    const diagram = aDiagram({
      elements: [
        artifact('x'),
        node('a', { parent: 'x' }),
        node('b', { parent: 'c' }),
        node('c', { parent: 'b' }),
        node('d', { parent: 'gone' }),
      ],
      relations: [path('d', 'd'), path('x', 'b'), path('a', 'gone')],
    });
    const svg = renderDeploymentDiagramSvg(diagram);
    expect(read(svg).querySelector('parsererror')).toBeNull();
    expect(
      drawDeploymentRelations(diagram, layoutDeploymentDiagram(diagram)).relations,
    ).toHaveLength(2);
    expect(textsIn(svg)).toContain('«artifact»');
  });
});

describe('renderDeploymentDiagramSvg', () => {
  const svg = renderDeploymentDiagramSvg(parseDeploymentDiagram(shop));

  it('draws boxes, cards, stereotypes and both kinds of lines', () => {
    expect(textsIn(svg)).toEqual(
      expect.arrayContaining([
        '«execution environment»',
        'Cluster',
        'Backup',
        '«artifact»',
        'orders.jar',
        'HTTPS',
      ]),
    );
    // Only the three dependencies are dashed and have an arrow.
    expect(svg.match(/marker-end=/g)).toHaveLength(3);
    expect(svg.match(/stroke-dasharray="6 4"/g)).toHaveLength(3);
    // The front, the top and the side of six nodes; the sheet of five artifacts.
    expect(svg.match(/stroke-linejoin="round"/g)).toHaveLength(18);
    expect(svg.match(/h6l4 4v9h-10z/g)).toHaveLength(5);
  });

  it('puts «stereotype» above the name, in the heading of a node with others inside', () => {
    const rows = textsIn(svg);
    expect(rows.indexOf('«device»')).toBe(rows.indexOf('Client') - 1);
  });

  it('draws what lies in a node over it, and the lines below the cards', () => {
    expect(svg.indexOf('>Cluster<')).toBeLessThan(svg.indexOf('>Worker<'));
    expect(svg.indexOf('>Worker<')).toBeLessThan(svg.indexOf('stroke-dasharray'));
    expect(svg.indexOf('stroke-dasharray')).toBeLessThan(svg.indexOf('>orders.jar<'));
  });

  it('draws the accent color of an element', () => {
    const plain = renderDeploymentDiagramSvg(aDiagram({ elements: [node('a'), artifact('b')] }));
    const colored = renderDeploymentDiagramSvg(
      aDiagram({
        elements: [node('a', { color: '#123456' }), artifact('b', { color: '#654321' })],
      }),
    );
    expect(plain).not.toContain('#123456');
    expect(colored).toContain('stroke="#123456"');
    expect(colored).toContain('stroke="#654321"');
  });

  it('says in the text alternative what lies in what, the paths and the dependencies', () => {
    expect(read(svg).querySelector('desc')?.textContent).toBe(
      'Where the parts of a web shop run. 6 nodes, 5 artifacts, 4 communication paths and ' +
        '3 dependencies. In Client: shop.js. In Cluster: Worker and Gateway. ' +
        'In Worker: orders.yaml and orders.jar. In Gateway: routes.conf. In Database server: schema.sql. ' +
        'A communication path joins Client and Gateway. ' +
        'A communication path joins Gateway and Worker. ' +
        'A communication path joins Worker and Database server. ' +
        'A communication path joins Database server and Backup. ' +
        'orders.jar depends on orders.yaml. orders.yaml depends on schema.sql. ' +
        'shop.js depends on routes.conf.',
    );
  });

  it('puts every id behind the prefix', () => {
    const dark = deploymentDiagramKind.svg(parseDeploymentDiagram(shop), {
      theme: 'dark',
      idPrefix: 'one-',
    });
    const ids = [...read(dark).querySelectorAll('[id]')].map((e) => e.id);
    expect(ids).toEqual(['one-title', 'one-desc', 'one-deployment-arrow']);
    expect(dark).toContain('marker-end="url(#one-deployment-arrow)"');
  });

  it('escapes the text of the document and draws an empty one', () => {
    const name = `<script>&"'`;
    const escaped = renderDeploymentDiagramSvg(
      aDiagram({ name, elements: [node('a', { name, stereotype: name })] }),
    );
    expect(escaped).not.toContain('<script>');
    expect(read(escaped).querySelector('parsererror')).toBeNull();
    expect(renderDeploymentDiagramSvg(deploymentDiagramKind.create('A'))).toContain(
      'An empty deployment diagram.',
    );
  });
});
