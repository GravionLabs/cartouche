// @vitest-environment jsdom
import {
  type Class,
  CLASS_MARKERS,
  type ClassDiagram,
  classDiagramKind,
  classMarkerDefs,
  drawClassRelations,
  layoutClassDiagram,
  parseClassDiagram,
  type Relation,
  RELATION_KINDS,
  renderClassDiagramSvg,
  textSize,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { largeClassDiagram, largeNestedClassDiagram } from '../testing/large';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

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
    readonly documentElement: Element;
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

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

const aRelation = (kind: Relation['kind'], fields: Partial<Relation> = {}): Relation => ({
  id: kind,
  kind,
  from: 'a',
  to: 'b',
  ...fields,
});

/** The lines of the relations: the only paths right below the root that are not filled. */
const linesOf = (svg: string) =>
  [...read(svg).querySelectorAll('svg > path[fill="none"]')].map((path) => ({
    d: path.getAttribute('d')!,
    start: path.getAttribute('marker-start'),
    end: path.getAttribute('marker-end'),
    dashed: path.hasAttribute('stroke-dasharray'),
  }));

const textOf = (svg: string, content: string) =>
  [...read(svg).querySelectorAll('text')].find((text) => text.textContent === content);

/** The room of the labels and multiplicities, estimated as the layout does: 8 by 18 a character. */
const textsOf = (svg: string) =>
  [...read(svg).querySelectorAll('svg > text, svg > g > rect[rx="4"] + text')].map((element) => {
    const text = element.textContent!;
    const width = Array.from(text).length * 8;
    const anchor = element.getAttribute('text-anchor');
    const at = Number(element.getAttribute('x'));
    const x = anchor === 'middle' ? at - width / 2 : anchor === 'end' ? at - width : at;
    return { text, x, y: Number(element.getAttribute('y')) - 9, width, height: 18 };
  });

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('renderClassDiagramSvg', () => {
  const diagram = parseClassDiagram(sample);

  it.each(['light', 'dark'] as const)('draws the sample in %s as stored', async (theme) => {
    const svg = renderClassDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/class-diagram/order-domain.${theme}.svg`,
    );
  });

  it('is light without a theme', () => {
    expect(renderClassDiagramSvg(diagram)).toBe(renderClassDiagramSvg(diagram, { theme: 'light' }));
  });

  it('draws packages and cards with stereotype, members and color', () => {
    const svg = renderClassDiagramSvg(diagram);
    expect(textOf(svg, 'Domain')).toBeDefined();
    expect(textOf(svg, '«value object»')).toBeDefined();
    expect(textOf(svg, '- status: OrderStatus')).toBeDefined();
    expect(textOf(svg, '+ checkout(): void')).toBeDefined();
    expect(textOf(svg, 'AggregateRoot')?.getAttribute('font-style')).toBe('italic');
    expect(textOf(svg, 'Order')?.hasAttribute('font-style')).toBe(false);
    expect(svg).toContain('fill="#8a2be2"');
    expect(svg).toContain('fill="#6187c5"');
    expect(textOf(svg, 'lines')).toBeDefined();
    expect(textOf(svg, '1..*')).toBeDefined();
  });

  it('gives each kind of relation its ends', () => {
    const ends = Object.fromEntries(
      RELATION_KINDS.map((kind) => {
        const [line] = linesOf(
          renderClassDiagramSvg(
            aDiagram({ classes: [aClass('a'), aClass('b')], relations: [aRelation(kind)] }),
          ),
        );
        return [kind, [line!.start, line!.end, line!.dashed]];
      }),
    );
    expect(ends).toEqual({
      association: [null, null, false],
      dependency: [null, 'url(#uml-arrow)', true],
      inheritance: [null, 'url(#uml-triangle)', false],
      aggregation: ['url(#uml-diamond-empty)', null, false],
      composition: ['url(#uml-diamond-filled)', null, false],
      realization: [null, 'url(#uml-triangle)', true],
    });
  });

  it('runs every relation at right angles, with rounded corners, between the routed ends', () => {
    const { routes } = layoutClassDiagram(diagram);
    const lines = linesOf(renderClassDiagramSvg(diagram));
    expect(lines).toHaveLength(diagram.relations.length);
    expect(lines.some(({ d }) => d.includes('Q'))).toBe(true);
    for (const [i, { d }] of lines.entries()) {
      // `M x y`, `L x y` and `Q cx cy x y`: each point is level with the one before it, except the
      // end of a curve, which is level with its control point.
      const points = d.match(/-?[\d.]+ -?[\d.]+/g)!.map((p) => p.split(' ').map(Number));
      const commands = d.match(/[MLQ]/g)!;
      let at = 0;
      for (const command of commands) {
        const count = command === 'Q' ? 2 : 1;
        for (let j = 0; j < count; j++, at++) {
          if (at === 0) continue;
          const [a, b] = [points[at - 1]!, points[at]!];
          expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
        }
      }
      const route = routes.get(diagram.relations[i]!.id)!;
      expect(points[0]).toEqual([route[0]!.x, route[0]!.y]);
      expect(points.at(-1)).toEqual([route.at(-1)!.x, route.at(-1)!.y]);
    }
  });

  it('goes around a card that is in the way, between the same ends', () => {
    const { elements } = layoutClassDiagram(diagram);
    const cards = diagram.classes.map(({ id }) => elements.get(id)!);
    const lines = linesOf(renderClassDiagramSvg(diagram));
    for (const [i, { d }] of lines.entries()) {
      const points = d.match(/-?[\d.]+ -?[\d.]+/g)!.map((p) => p.split(' ').map(Number));
      for (let j = 1; j < points.length; j++) {
        const [[ax, ay], [bx, by]] = [points[j - 1]!, points[j]!] as [number[], number[]];
        const through = cards.filter(
          (r) =>
            Math.min(ax!, bx!) < r.x + r.width &&
            Math.max(ax!, bx!) > r.x &&
            Math.min(ay!, by!) < r.y + r.height &&
            Math.max(ay!, by!) > r.y,
        );
        expect({ id: diagram.relations[i]!.id, through }).toEqual({
          id: diagram.relations[i]!.id,
          through: [],
        });
      }
    }
  });

  it('keeps labels and multiplicities clear of the cards and of each other', () => {
    const { elements } = layoutClassDiagram(diagram);
    const cards = diagram.classes.map(({ id }) => elements.get(id)!);
    const boxes = textsOf(renderClassDiagramSvg(diagram));
    expect(boxes.map(({ text }) => text).sort()).toEqual(['1', '1', '1..*', 'lines', 'unit price']);
    for (const [i, box] of boxes.entries()) {
      const others = [...cards, ...boxes.slice(i + 1)];
      expect({ text: box.text, over: others.filter((other) => overlap(box, other)) }).toEqual({
        text: box.text,
        over: [],
      });
    }
  });

  it('keeps the multiplicity of the total nearer to Money than to OrderLine', () => {
    const { elements } = layoutClassDiagram(diagram);
    // The `1` of the composition stands above the card of Order, the other one beside Money.
    const [total] = textsOf(renderClassDiagramSvg(diagram))
      .filter(({ text }) => text === '1')
      .sort((a, b) => b.x - a.x);
    const away = (id: string) => {
      const card = elements.get(id)!;
      return Math.hypot(
        Math.max(0, card.x - total!.x - total!.width, total!.x - card.x - card.width),
        Math.max(0, card.y - total!.y - total!.height, total!.y - card.y - card.height),
      );
    };
    expect(away('money')).toBeLessThan(away('order-line'));
  });

  it('keeps a label that fits its line on it, and moves one that would hide it', () => {
    const between = (label: string) =>
      renderClassDiagramSvg(
        aDiagram({
          classes: [
            aClass('a', { position: { x: 0, y: 0 } }),
            aClass('b', { position: { x: 224, y: 0 } }),
          ],
          relations: [aRelation('association', { label })],
        }),
      );
    const [fits] = textsOf(between('a'));
    const [wide] = textsOf(between('much too long'));
    const lineY = Number(linesOf(between('a'))[0]!.d.split(' ')[1]);
    expect(fits!.y + fits!.height / 2).toBe(lineY);
    expect(wide!.y + wide!.height).toBeLessThan(lineY);
  });

  it('leaves room for every marker before the line turns', () => {
    const lines = linesOf(renderClassDiagramSvg(diagram));
    for (const { d, start, end } of lines) {
      // The first corner starts where the straight piece ends, its control point is the turn.
      const points = d.match(/-?[\d.]+ -?[\d.]+/g)!.map((p) => p.split(' ').map(Number));
      const length = (a: number[], b: number[]) =>
        Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!);
      const turns = points.length > 2;
      for (const [marker, tip, turn] of [
        [start, points[0]!, points[turns ? 2 : 1]!],
        [end, points.at(-1)!, points.at(turns ? -3 : -2)!],
      ] as const) {
        if (!marker) continue;
        const name = marker.slice('url(#uml-'.length, -1) as keyof typeof CLASS_MARKERS;
        expect(length(tip, turn)).toBeGreaterThanOrEqual(CLASS_MARKERS[name].width + 8);
      }
    }
  });

  it('keeps apart two relations between the same classes, and draws one to itself', () => {
    const lines = linesOf(
      renderClassDiagramSvg(
        aDiagram({
          classes: [aClass('a'), aClass('b', { position: { x: 400, y: 300 } })],
          relations: [
            aRelation('association', { id: '1' }),
            aRelation('association', { id: '2' }),
            aRelation('composition', { id: '3', to: 'a' }),
          ],
        }),
      ),
    );
    expect(new Set(lines.map(({ d }) => d)).size).toBe(3);
    expect(lines[2]!.start).toBe('url(#uml-diamond-filled)');
  });

  it('escapes the text of the document', () => {
    const name = `<script>&"'\u0001`;
    const svg = renderClassDiagramSvg(
      aDiagram({
        name,
        packages: [{ id: 'p', name, layer: name }],
        classes: [
          aClass('a', {
            name,
            package: 'p',
            stereotype: name,
            attributes: [{ visibility: '+', name, type: name }],
            methods: [{ visibility: '+', name, params: name, returns: name }],
            notes: [`${name}\nsecond`],
          }),
          aClass('b'),
        ],
        relations: [
          aRelation('association', { label: name, multiplicity: { from: name, to: name } }),
        ],
      }),
    );
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('\u0001');
    const document = read(svg);
    expect(document.querySelector('parsererror')).toBeNull();
    expect(document.querySelector('title')?.textContent).toBe('<script>&"\'\uFFFD');
    expect(textOf(svg, 'second')).toBeDefined();
  });

  it('has the text alternative as its description, and the root points to both', () => {
    const svg = renderClassDiagramSvg(
      { ...classDiagramKind.create('A <b>'), description: 'One & "two"\nthree' },
      { idPrefix: 'one-' },
    );
    const root = svg.slice(0, svg.indexOf('\n'));
    expect(root).toContain('role="img" aria-labelledby="one-title" aria-describedby="one-desc">');
    expect(svg.split('\n').slice(1, 3)).toEqual([
      '<title id="one-title">A &lt;b&gt;</title>',
      '<desc id="one-desc">One &amp; &quot;two&quot; three An empty class diagram.</desc>',
    ]);
  });

  it('leaves out a relation to an unknown class', () => {
    const known = aDiagram({ classes: [aClass('a'), aClass('b')] });
    const svg = renderClassDiagramSvg({
      ...known,
      relations: [
        aRelation('dependency', { to: 'gone', label: 'lost' }),
        aRelation('association', { from: 'gone' }),
      ],
    });
    expect(svg).toBe(renderClassDiagramSvg(known));
  });

  it('draws an empty diagram', () => {
    const svg = renderClassDiagramSvg(classDiagramKind.create('A'));
    expect(read(svg).querySelector('parsererror')).toBeNull();
  });

  it('keeps everything within the picture', () => {
    const svg = renderClassDiagramSvg(
      aDiagram({
        classes: [aClass('a')],
        relations: [aRelation('association', { to: 'a', label: 'a long label of a loop' })],
      }),
    );
    const [x, y, width, height] = read(svg)
      .documentElement.getAttribute('viewBox')!
      .split(' ')
      .map(Number) as [number, number, number, number];
    for (const rect of read(svg).querySelectorAll('rect')) {
      const at = (name: string) => Number(rect.getAttribute(name));
      expect(at('x')).toBeGreaterThanOrEqual(x);
      expect(at('y')).toBeGreaterThanOrEqual(y);
      expect(at('x') + at('width')).toBeLessThanOrEqual(x + width);
      expect(at('y') + at('height')).toBeLessThanOrEqual(y + height);
    }
  });

  it('draws a relation over its bends, in a picture that holds them', () => {
    const svg = renderClassDiagramSvg(
      aDiagram({
        classes: [
          aClass('a', { position: { x: 0, y: 0 } }),
          aClass('b', { position: { x: 0, y: 300 } }),
        ],
        relations: [
          aRelation('association', {
            bends: [
              { x: 900, y: 20 },
              { x: 900, y: 320 },
            ],
          }),
        ],
      }),
    );
    // Each bend is the control point of a rounded corner.
    const { d } = linesOf(svg)[0]!;
    expect(d.match(/Q[-\d.]+ [-\d.]+/g)).toEqual(['Q900 20', 'Q900 320']);
    const [x, , width] = read(svg)
      .documentElement.getAttribute('viewBox')!
      .split(' ')
      .map(Number) as [number, number, number, number];
    expect(x + width).toBeGreaterThan(900);
  });

  it('is the svg of the kind, with every id behind the prefix', () => {
    const svg = classDiagramKind.svg(diagram, { theme: 'dark', idPrefix: 'one-' });
    expect(svg).toBe(renderClassDiagramSvg(diagram, { theme: 'dark', idPrefix: 'one-' }));
    const ids = [...read(svg).querySelectorAll('[id]')].map((element) => element.id);
    // Title, description and the markers but `arrow-start`, which this diagram does not use.
    expect(ids).toHaveLength(Object.keys(CLASS_MARKERS).length + 1);
    expect(ids.every((id) => id.startsWith('one-'))).toBe(true);
    const references = [...svg.matchAll(/url\(#([^)]*)\)/g)].map(([, id]) => id!);
    expect(references.length).toBeGreaterThan(0);
    expect(references.every((id) => ids.includes(id))).toBe(true);
  });

  it('defines the markers once, as exported', () => {
    const svg = renderClassDiagramSvg(diagram);
    expect(svg).toContain(
      classMarkerDefs('', { line: '#67676c', hollow: '#ffffff' }, diagram.relations),
    );
    expect(svg.match(/<marker /g)).toHaveLength(Object.keys(CLASS_MARKERS).length - 1);
  });
});

describe('navigable ends', () => {
  const pair = (relation: Partial<Relation>): ClassDiagram =>
    aDiagram({
      classes: [
        aClass('a', { position: { x: 0, y: 0 } }),
        aClass('b', { position: { x: 400, y: 300 } }),
      ],
      relations: [{ id: 'r', kind: 'association', from: 'a', to: 'b', ...relation }],
    });
  const ends = (relation: Partial<Relation>) => {
    // Without the definitions, whose markers are paths too.
    const svg = renderClassDiagramSvg(pair(relation)).replace(/<defs>[\s\S]*<\/defs>/, '');
    const line = /<path d="[^"]*" fill="none"[^>]*\/>/.exec(svg)![0];
    return [
      /marker-start="url\(#([^)]*)\)"/.exec(line)?.[1],
      /marker-end="url\(#([^)]*)\)"/.exec(line)?.[1],
    ];
  };

  it.each([
    [{}, [undefined, undefined]],
    [{ navigable: 'to' }, [undefined, 'uml-arrow']],
    [{ navigable: 'from' }, ['uml-arrow-start', undefined]],
    [{ navigable: 'both' }, ['uml-arrow-start', 'uml-arrow']],
    [{ kind: 'composition', navigable: 'from' }, ['uml-diamond-filled', undefined]],
  ] as const)('draws %o with the heads %o', (relation, expected) => {
    expect(ends(relation)).toEqual(expected);
  });

  it('defines the head at the start only where it is used', () => {
    const plain = renderClassDiagramSvg(pair({}));
    expect(plain).not.toContain('arrow-start');
    expect(renderClassDiagramSvg(pair({ kind: 'dependency', navigable: 'from' }))).not.toContain(
      'arrow-start',
    );
    expect(renderClassDiagramSvg(pair({ navigable: 'from' }))).toContain('id="uml-arrow-start"');
  });
});

describe('static and abstract members', () => {
  const marked = (marks: { static?: true; abstract?: true }) =>
    aDiagram({
      classes: [
        aClass('a', {
          attributes: [
            { visibility: '-', name: 'count', type: '', ...(marks.static && { static: true }) },
          ],
          methods: [{ visibility: '+', name: 'run', params: '', returns: '', ...marks }],
        }),
      ],
    });
  const styleOf = (svg: string, content: string) => {
    const element = [...read(svg).querySelectorAll('text')].find((t) => t.textContent === content)!;
    return [element.getAttribute('text-decoration'), element.getAttribute('font-style')];
  };

  it.each([
    [{}, [null, null], [null, null]],
    [{ static: true }, ['underline', null], ['underline', null]],
    [{ abstract: true }, [null, null], [null, 'italic']],
    [{ static: true, abstract: true }, ['underline', null], ['underline', 'italic']],
  ] as const)('draws %j', (marks, attribute, method) => {
    const svg = renderClassDiagramSvg(marked(marks));
    expect(styleOf(svg, '- count')).toEqual(attribute);
    expect(styleOf(svg, '+ run()')).toEqual(method);
  });

  it('does not change the size of a card', () => {
    const size = (diagram: ClassDiagram) => layoutClassDiagram(diagram).elements.get('a');
    expect(size(marked({ static: true, abstract: true }))).toEqual(size(marked({})));
  });
});

describe('a class with a CJK name', () => {
  // Longer than the narrowest card takes: every character is one em of the 13 px of the name.
  const name = '订单服务管理中心'.repeat(3);

  it('is drawn with a card that the name fits into', () => {
    const svg = read(renderClassDiagramSvg(aDiagram({ classes: [aClass('a', { name })] })));
    const [card] = svg.querySelectorAll('g rect');
    const width = Number(card!.getAttribute('width'));
    const drawn = [...svg.querySelectorAll('text')].find((t) => t.textContent === name)!;
    expect(width).toBeGreaterThanOrEqual(
      Array.from(name).length * Number(drawn.getAttribute('font-size')),
    );
    expect(width).toBeGreaterThanOrEqual(textSize(name).width);
  });
});

describe('the notes and frames of a class diagram', () => {
  const plain = aDiagram({
    packages: [{ id: 'p', name: 'Domain' }],
    classes: [aClass('a', { package: 'p' }), aClass('b', { package: 'p' }), aClass('c')],
    relations: [aRelation('association', { label: 'uses' })],
  });
  const annotated: ClassDiagram = {
    ...plain,
    annotations: [
      { id: 'why', type: 'note', text: 'Because <b>', to: 'a', color: 'red' },
      { id: 'lost', type: 'note', text: 'Lost', to: 'gone' },
      { id: 'one', type: 'frame', name: 'Phase 1', color: 'teal', around: ['a', 'gone'] },
      { id: 'none', type: 'frame', name: 'Nothing', around: ['gone'] },
    ],
  };
  const description = (svg: string) => read(svg).querySelector('desc')!.textContent;

  it('are drawn in their color, the frames behind and the notes in front of everything', () => {
    const svg = renderClassDiagramSvg(annotated);
    const at = (text: string) => svg.indexOf(`>${text}</text>`);

    expect(at('Phase 1')).toBeGreaterThan(0);
    expect(at('Phase 1')).toBeLessThan(at('Domain'));
    expect(at('Because &lt;b&gt;')).toBeGreaterThan(at('uses'));
    expect(at('Nothing')).toBe(-1);
    expect(svg).toContain('stroke="#6eaea3"');
    // One line: the target of the other note is unknown.
    expect(svg.match(/<path [^>]*stroke="#c76e67"[^>]*>/g)).toHaveLength(1);
    expect(svg.match(/stroke-dasharray="4 3"/g)).toHaveLength(1);
  });

  it('are counted in the text alternative, only those that are drawn', () => {
    expect(description(renderClassDiagramSvg(annotated))).toBe(
      '3 classes and 1 relation in 1 package. 2 notes and 1 frame.',
    );
    expect(description(renderClassDiagramSvg(plain))).toBe(
      '3 classes and 1 relation in 1 package.',
    );
  });

  it('follow the theme and the options of the drawing', () => {
    const dark = renderClassDiagramSvg(annotated, { theme: 'dark' });
    const auto = renderClassDiagramSvg(annotated, { theme: 'auto', idPrefix: 'x-' });
    const bare = renderClassDiagramSvg(annotated, { background: 'none' });

    expect(textOf(dark, 'Phase 1')!.getAttribute('fill')).toBe('#dfdfd6');
    expect(textOf(auto, 'Lost')!.getAttribute('class')).toBe('x-fill-3c3c43-dfdfd6');
    expect(auto).not.toContain('light-dark(');
    expect([...read(auto).querySelectorAll('[id]')].every(({ id }) => id.startsWith('x-'))).toBe(
      true,
    );
    expect(textOf(bare, 'Phase 1')).toBeDefined();
    expect(renderClassDiagramSvg(annotated)).toContain('fill="#ffffff"/>\n<g>');
    expect(bare).not.toContain('fill="#ffffff"/>\n<g>');
  });

  it('move with the elements, and leave these where they are', () => {
    const before = layoutClassDiagram(annotated);
    const moved = layoutClassDiagram({
      ...annotated,
      classes: annotated.classes.map((c) =>
        c.id === 'a' ? { ...c, position: { x: 1000, y: 700 } } : c,
      ),
    });
    const sideways = layoutClassDiagram({
      ...annotated,
      direction: 'left-right',
      annotations: [{ id: 'one', type: 'frame', around: ['a', 'b'] }],
    });

    for (const [id, rect] of layoutClassDiagram(plain).elements) {
      expect(before.elements.get(id)).toEqual(rect);
    }
    expect(moved.elements.get('one')).toMatchObject({ x: 990, width: 180 });
    expect(before.elements.get('one')!.x).not.toBe(990);
    const [a, b] = [sideways.elements.get('a')!, sideways.elements.get('b')!];
    expect(sideways.elements.get('one')).toEqual({
      x: a.x - 10,
      y: Math.min(a.y, b.y) - 10,
      width: b.x + b.width - a.x + 20,
      height: Math.max(a.y + a.height, b.y + b.height) - Math.min(a.y, b.y) + 20,
    });
  });

  it.each([
    ['flat', largeClassDiagram(200)],
    ['nested', largeNestedClassDiagram(200)],
  ])('cover nothing in a large diagram, %s', (_, large) => {
    const targets = [...large.packages, ...large.classes, ...large.relations.slice(0, 60)];
    const diagram: ClassDiagram = {
      ...large,
      annotations: [
        ...targets.map(({ id }) => ({
          id: `note-${id}`,
          type: 'note' as const,
          text: `Why there is ${id}, in a few more words.`,
          to: id,
        })),
        ...Array.from({ length: 15 }, (_, i) => ({
          id: `frame-${i}`,
          type: 'frame' as const,
          name: `Phase ${i}`,
          around: [`class-${i * 13 + 1}`, `class-${i * 13 + 2}`],
        })),
      ],
    };
    const { elements, annotations } = layoutClassDiagram(diagram);
    const notes = [...annotations!.notes.values()];
    const others = [
      ...diagram.classes.map(({ id }) => elements.get(id)!),
      ...diagram.packages.map(({ id }) => ({ ...elements.get(id)!, height: 25 })),
      ...drawClassRelations(large, layoutClassDiagram(large)).texts.map(({ box }) => box),
      ...[...annotations!.frames.values()].map(({ name }) => name!),
    ];

    expect(notes).toHaveLength(targets.length);
    const covered = notes.filter((note, i) =>
      [...others, ...notes.slice(i + 1)].some((other) => overlap(note, other)),
    );
    expect(covered).toEqual([]);
  });
});
