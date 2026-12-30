// @vitest-environment jsdom
import {
  classDiagramKind,
  parseClassDiagram,
  renderClassDiagramDiffSvg,
  renderClassDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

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
/** The card or package that names it. */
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
type Box = ReturnType<typeof boxOf>;
const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content);

const diagram = (body: string) =>
  parseClassDiagram(`kind: class-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`classes:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
    attributes:
      - { visibility: "-", name: total, type: number }
      - { visibility: "-", name: note, type: string }
  - id: cart
    name: Cart
    position: { x: 400, y: 0 }
  - id: customer
    name: Customer
    position: { x: 0, y: 300 }
relations:
  - { id: holds, kind: association, from: customer, to: cart, label: holds }
`);
const NEW = diagram(`classes:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: pay }
  - id: customer
    name: Customer
    stereotype: entity
    position: { x: 0, y: 300 }
  - id: invoice
    name: Invoice
relations:
  - { id: bills, kind: dependency, from: invoice, to: order, label: bills }
`);

describe('renderClassDiagramDiffSvg', () => {
  const svg = renderClassDiagramDiffSvg(OLD, NEW);

  it('marks what was added, removed and changed, and mutes the rest', () => {
    expect(marksOf(groupOf(svg, 'Invoice'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Cart'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Customer'))).toEqual(['mark-changed']);
    expect(textOf(svg, 'Order')!.getAttribute('fill')).toBe('#67676c');
  });

  it('marks the single member of a class', () => {
    const order = groupOf(svg, 'Order');

    expect(marksOf(order)).toEqual(['mark-changed', 'mark-removed', 'mark-added']);
    expect(textOf(svg, '- note: string')).toBeDefined();
    expect(textOf(svg, '- total: Money')!.getAttribute('fill')).toBe('#3c3c43');
  });

  it('gives every mark a sign, dashes what is removed and has a legend', () => {
    const signs = all(svg, 'g[class^="sign-"]');
    // Without that of the legend.
    const count = (mark: string) =>
      signs.filter((s) => s.getAttribute('class') === `sign-${mark}`).length - 1;

    // Added: a card, a method and a relation; removed alike; changed: a card and an attribute.
    expect([count('added'), count('removed'), count('changed')]).toEqual([3, 3, 2]);
    for (const rect of all(svg, '.mark-removed')) {
      expect(rect.getAttribute('stroke-dasharray')).toBe('3 3');
    }
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
  });

  it('lets a removed class stand where it was', () => {
    const cart = groupOf(svg, 'Cart').querySelector('rect')!;

    expect([cart.getAttribute('x'), cart.getAttribute('y')]).toEqual(['400', '0']);
  });

  it('places a removed class anew when a new one stands where it was', () => {
    const covered = renderClassDiagramDiffSvg(
      diagram('classes:\n  - { id: a, name: Old, position: { x: 0, y: 0 } }\n'),
      diagram('classes:\n  - { id: b, name: New, position: { x: 0, y: 0 } }\n'),
    );

    expect(groupOf(covered, 'Old').querySelector('rect')!.getAttribute('x')).not.toBe('0');
  });

  it('places a removed package anew when a new one stands where it was', () => {
    const packaged = (id: string, name: string) =>
      diagram(`packages:
  - { id: ${id}, name: ${name}, position: { x: 0, y: 0 }, size: { width: 400, height: 250 } }
classes:
  - { id: a, name: A, package: ${id}, position: { x: 24, y: 40 } }
  - { id: b, name: B, package: ${id}, position: { x: 200, y: 40 } }
`);

    const covered = renderClassDiagramDiffSvg(packaged('p', 'Pack'), packaged('q', 'Renamed'));

    const [gone, here] = [boxOf(covered, 'Pack'), boxOf(covered, 'Renamed')];
    expect(marksOf(groupOf(covered, 'Pack'))).toEqual(['mark-removed']);
    expect(apart(gone, here)).toBe(true);
  });

  it('takes the removed classes of a covered package along', () => {
    const covered = renderClassDiagramDiffSvg(
      diagram(`packages:
  - { id: p, name: Pack, position: { x: 0, y: 0 } }
classes:
  - { id: a, name: Gone, package: p, position: { x: 250, y: 40 } }
`),
      diagram('packages:\n  - { id: q, name: Renamed, position: { x: 0, y: 0 } }\n'),
    );

    const [pack, card] = [boxOf(covered, 'Pack'), boxOf(covered, 'Gone')];
    expect(apart(pack, boxOf(covered, 'Renamed'))).toBe(true);
    expect(apart(pack, card)).toBe(false);
  });

  it.each([
    ['below', '{ x: 0, y: 90 }'],
    ['beside', '{ x: 170, y: 0 }'],
  ])('makes room for removed members of a card with another one %s it', (_, position) => {
    const two = (names: readonly string[]) =>
      diagram(`classes:
  - id: a
    name: Aaa
    position: { x: 0, y: 0 }
    attributes:
${names.map((name) => `      - { visibility: "-", name: ${name}, type: string }`).join('\n')}
  - { id: b, name: Bbb, position: ${position} }
`);
    const long = 'a'.repeat(40);

    const grown = renderClassDiagramDiffSvg(two(['f1', 'f2', 'f3', 'f4', long]), two(['f1']));

    expect(apart(boxOf(grown, 'Aaa'), boxOf(grown, 'Bbb'))).toBe(true);
    expect(marksOf(groupOf(grown, 'Bbb'))).toEqual([]);
  });

  it('grows the package of a grown card and moves what is below', () => {
    const packaged = (names: readonly string[]) =>
      diagram(`packages:
  - { id: p, name: Pack, position: { x: 0, y: 0 }, size: { width: 250, height: 150 } }
classes:
  - id: a
    name: Aaa
    package: p
    position: { x: 24, y: 40 }
    attributes:
${names.map((name) => `      - { visibility: "-", name: ${name}, type: string }`).join('\n')}
  - { id: b, name: Bbb, position: { x: 0, y: 170 } }
`);

    const grown = renderClassDiagramDiffSvg(
      packaged(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']),
      packaged(['f1']),
    );

    const [pack, card, below] = ['Pack', 'Aaa', 'Bbb'].map((name) => boxOf(grown, name));
    expect(pack!.y + pack!.height).toBeGreaterThanOrEqual(card!.y + card!.height);
    expect(apart(pack!, below!)).toBe(true);
    expect(marksOf(groupOf(grown, 'Aaa'))).toContain('mark-removed');
  });

  it('keeps apart a removed element and another with its id', () => {
    const reused = renderClassDiagramDiffSvg(
      diagram('classes:\n  - { id: x, name: Gone }\n'),
      diagram('packages:\n  - { id: x, name: Area }\n'),
    );

    expect(marksOf(groupOf(reused, 'Gone'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(reused, 'Area'))).toEqual(['mark-added']);
  });

  it('sums up the changes in its text alternative', () => {
    const desc = read(svg).querySelector('desc')!.textContent!;

    expect(desc).toMatch(/^\d+ changes: removed class "Cart"; added class "Invoice"; /);
    expect(desc).toContain('changed attribute "Order.total"');
    expect(desc).toContain('3 classes and 1 relation');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderClassDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderClassDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(classDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderClassDiagramSvg(NEW));
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderClassDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});

describe('navigable', () => {
  const at = (navigable: string) =>
    diagram(`classes:
  - { id: a, name: A }
  - { id: b, name: B }
relations:
  - { id: r, kind: association, from: a, to: b${navigable} }
`);

  it('marks the relation, with a head of the color of the mark', () => {
    const svg = renderClassDiagramDiffSvg(at(''), at(', navigable: from'));
    expect(svg).toContain('marker-start="url(#changed-uml-arrow-start)"');
    expect(svg).toContain('id="changed-uml-arrow-start"');
  });
});

describe('static and abstract members in the comparison picture', () => {
  const member = (marks: string) =>
    diagram(
      `classes:\n  - { id: a, name: A, methods: [{ visibility: "+", name: run${marks} }] }\n`,
    );

  it('marks a member whose mark changed', () => {
    const svg = renderClassDiagramDiffSvg(member(''), member(', abstract: true'));
    expect(marksOf(groupOf(svg, 'A'))).toEqual(['mark-changed']);
    expect(textOf(svg, '+ run()')!.getAttribute('font-style')).toBe('italic');
  });
});

describe('the notes and frames of a comparison', () => {
  it('mark what is new, and none of it is about what was removed', () => {
    const old = diagram(`classes:
  - { id: a, name: Stays }
  - { id: gone, name: Gone }
`);
    const now = diagram(`classes:
  - { id: a, name: Stays }
annotations:
  - { id: n, type: note, text: Missing, to: gone }
  - { id: f, type: frame, name: Phase, around: [a] }
`);
    const svg = renderClassDiagramDiffSvg(old, now);

    expect(textOf(svg, 'Gone')).toBeDefined();
    expect(textOf(svg, 'Phase')).toBeDefined();
    expect(textOf(svg, 'Missing')).toBeDefined();
    expect(svg).not.toContain('stroke-dasharray="4 3"');
  });

  it('do not clash with the id of something removed', () => {
    const old = diagram('classes:\n  - { id: a, name: Stays }\n  - { id: x, name: Gone }\n');
    const now = diagram(
      'classes:\n  - { id: a, name: Stays }\nannotations:\n  - { id: x, type: note, text: New }\n',
    );
    const svg = renderClassDiagramDiffSvg(old, now);

    expect(apart(boxOf(svg, 'Gone'), boxOf(svg, 'New'))).toBe(true);
  });
});

describe('a removed note of a comparison', () => {
  const now = diagram('classes:\n  - { id: b, name: New, position: { x: 0, y: 0 } }\n');
  const old = diagram(`classes:
  - { id: a, name: Gone, position: { x: 600, y: 0 } }
annotations:
  - { id: n, type: note, text: About, to: a, position: { x: 0, y: 0 } }
`);

  it('leads to the removed element and covers nothing that is new', () => {
    const svg = renderClassDiagramDiffSvg(old, now);

    // The line of the note, to the removed class.
    expect(svg).toContain('stroke="#c62828" stroke-dasharray="3 3"/></g>');
    expect(marksOf(groupOf(svg, 'About'))).toEqual(['mark-removed']);
    expect(apart(boxOf(svg, 'About'), boxOf(svg, 'New'))).toBe(true);
  });

  it('is reported, and its position is counted only when it moved', () => {
    const moved = diagram(`classes:
  - { id: a, name: Gone, position: { x: 600, y: 0 } }
annotations:
  - { id: n, type: note, text: About, to: a, position: { x: 9, y: 0 } }
`);

    expect(classDiagramKind.diff!(old, moved)).toEqual({ changes: [], positionsChanged: 1 });
  });
});

describe('the bends in the picture of a comparison', () => {
  const state = (classes: string, relations: string) =>
    diagram(`classes:\n${classes}relations:\n${relations}`);
  const two = `  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 0, y: 400 } }
`;
  const relation = (id: string, x: number) =>
    `  - { id: ${id}, kind: association, from: a, to: b, bends: [{ x: ${x}, y: 200 }] }\n`;
  /** Whether a line passes this x, which only a bend leads it to. */
  const passes = (svg: string, x: number) =>
    all(svg, 'path').some((path) => new RegExp(`\\b${x}\\b`).test(path.getAttribute('d') ?? ''));

  it('are those of the removed and of the added relation', () => {
    const svg = renderClassDiagramDiffSvg(
      state(two, relation('old', 611)),
      state(two, relation('new', 733)),
    );

    expect(passes(svg, 611)).toBe(true);
    expect(passes(svg, 733)).toBe(true);
  });

  it('move with a removed relation whose classes moved together', () => {
    const aside = `  - { id: a, name: A, position: { x: 1000, y: 0 } }
  - { id: b, name: B, position: { x: 1000, y: 400 } }
`;
    const svg = renderClassDiagramDiffSvg(
      state(two, relation('old', 611)),
      diagram(`classes:\n${aside}`),
    );

    expect(passes(svg, 1611)).toBe(true);
    expect(passes(svg, 611)).toBe(false);
  });

  it('move with a kept relation whose classes a removed one pushes aside', () => {
    const classes = '  - { id: a, name: A }\n  - { id: b, name: B }\n';
    const gone = '  - { id: gone, name: Gone, position: { x: 500, y: 0 } }\n';

    const svg = renderClassDiagramDiffSvg(
      state(classes + gone, relation('r', 611)),
      state(classes, relation('r', 611)),
    );

    // The classes go right of the removed one, 740 from where they stand without it.
    expect(boxOf(svg, 'A').x).toBe(740);
    expect(passes(svg, 1351)).toBe(true);
    expect(passes(svg, 611)).toBe(false);
  });

  it('move on when a card grown by its removed members makes room', () => {
    const grown = (attributes: number) => {
      const members = Array.from(
        { length: attributes },
        (_, i) => `{ visibility: "-", name: f${i}, type: string }`,
      );
      return state(
        `  - { id: top, name: Top, position: { x: 0, y: 0 }, attributes: [${members.join(', ')}] }
  - { id: a, name: A, position: { x: 0, y: 150 } }
  - { id: b, name: B, position: { x: 0, y: 350 } }
`,
        relation('r', 611),
      );
    };

    const svg = renderClassDiagramDiffSvg(grown(20), grown(0));

    // The classes below move down by 376, and the bend with them, from y 200.
    expect(boxOf(svg, 'A').y).toBe(526);
    expect(all(svg, 'path').map((path) => path.getAttribute('d'))).toContainEqual(
      expect.stringContaining('Q611 576 '),
    );
  });
});
