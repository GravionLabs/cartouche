// @vitest-environment jsdom
import {
  componentDiagramKind,
  parseComponentDiagram,
  renderComponentDiagramDiffSvg,
  renderComponentDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { accentColor, THEMES } from '@gravionlabs/cartouche-drawing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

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
/** The element that names it. */
const groupOf = (svg: string, name: string) =>
  all(svg, 'svg > g').find((g) =>
    [...g.querySelectorAll('text')].some((text) => text.textContent === name),
  )!;
const marksOf = (element: Element) =>
  [...element.querySelectorAll('[class^="mark-"]')].map((rect) => rect.getAttribute('class'));
/** The teal of the light theme, which only the unchanged Cart has. */
const colorOfCart = accentColor('teal', THEMES.light);
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content)!;

const diagram = (body: string) =>
  parseComponentDiagram(`kind: component-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: back, type: package, name: Backend }
  - { id: orders, name: Orders, parent: back }
  - { id: old, name: Legacy, parent: back }
  - { id: cart, name: Cart, color: teal }
  - { id: api, type: interface, name: Api }
  - { id: pay, type: interface, name: Payments }
relations:
  - { id: a, kind: provides, from: orders, to: api }
  - { id: b, kind: requires, from: cart, to: api, label: reads }
  - { id: c, kind: requires, from: orders, to: pay }
  - { id: d, kind: depends-on, from: old, to: orders }
`);
const NEW = diagram(`elements:
  - { id: back, type: package, name: Backend }
  - { id: orders, name: Orders, stereotype: service, parent: back }
  - { id: cart, name: Cart, color: teal }
  - { id: api, type: interface, name: Api }
  - { id: pay, type: interface, name: Payments }
  - { id: mail, name: Mail }
relations:
  - { id: a, kind: provides, from: orders, to: api }
  - { id: b, kind: requires, from: cart, to: api, label: reads }
  - { id: e, kind: requires, from: mail, to: pay, label: bills }
`);

describe('renderComponentDiagramDiffSvg', () => {
  const svg = renderComponentDiagramDiffSvg(OLD, NEW);

  it('marks what was added, removed and changed, and puts the removed back', () => {
    expect(marksOf(groupOf(svg, 'Mail'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Legacy'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Orders'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Cart'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Backend'))).toEqual([]);
    expect(all(svg, '.legend')).toHaveLength(1);
  });

  it('marks the lines, their signs and arrows, and mutes the rest', () => {
    const paths = all(svg, 'svg > path');
    const removed = paths.filter((p) => p.getAttribute('stroke-dasharray') === '3 3');

    // The dependency and the required interface of the old diagram.
    expect(removed).toHaveLength(2);
    expect(
      removed.some((p) => p.getAttribute('marker-end') === 'url(#removed-component-arrow)'),
    ).toBe(true);
    expect(paths.filter((p) => p.getAttribute('opacity') === '0.5')).toHaveLength(2);
    expect(all(svg, '.sign-added')).toHaveLength(3); // the card, the line and the legend
    expect(textOf(svg, 'reads').getAttribute('fill')).not.toBe(
      textOf(svg, 'bills').getAttribute('fill'),
    );
    expect(textOf(svg, 'Cart').getAttribute('fill')).not.toBe(
      textOf(svg, 'Mail').getAttribute('fill'),
    );
    expect(svg).not.toContain(colorOfCart);
  });

  it('gives a half circle the mark of its relations, and none when they differ', () => {
    const elements = `elements:
  - { id: a, name: A }
  - { id: b, name: B }
  - { id: i, type: interface, name: I }
`;
    const one = 'relations:\n  - { id: r, kind: requires, from: a, to: i }\n';
    const none = diagram(`${elements}relations: []\n`);

    const added = renderComponentDiagramDiffSvg(none, diagram(elements + one));
    expect(all(added, '.socket-added')).toHaveLength(1);
    const removed = renderComponentDiagramDiffSvg(diagram(elements + one), none);
    expect(all(removed, '.socket-removed')).toHaveLength(1);
    const mixed = renderComponentDiagramDiffSvg(
      diagram(elements + one),
      diagram(`${elements}${one}  - { id: s, kind: requires, from: b, to: i }\n`),
    );
    expect(all(mixed, '[class^="socket-"]')).toHaveLength(0);
  });

  it('puts nothing into what is an interface now', () => {
    const retyped = renderComponentDiagramDiffSvg(
      diagram(`elements:
  - { id: p, name: Holder }
  - { id: c, name: Inner, parent: p }
  - { id: x, name: User }
relations: []
`),
      diagram(`elements:
  - { id: p, type: interface, name: Holder }
  - { id: x, name: User }
relations:
  - { id: r, kind: requires, from: x, to: p }
`),
    );

    expect(marksOf(groupOf(retyped, 'Inner'))).toEqual(['mark-removed']);
    // The interface stays a circle, with the half circle of what requires it.
    expect(groupOf(retyped, 'Holder').querySelector('circle')).not.toBeNull();
    expect(all(retyped, '.socket-added')).toHaveLength(1);
  });

  it('says the changes in the text alternative', () => {
    expect(read(svg).querySelector('desc')!.textContent).toContain('added component "Mail"');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderComponentDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderComponentDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(componentDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderComponentDiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    fc.assert(
      fc.property(diagrams, diagrams, (a, b) => {
        expect(renderComponentDiagramDiffSvg(a, b)).toContain('</svg>');
      }),
      RUNS,
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderComponentDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});
