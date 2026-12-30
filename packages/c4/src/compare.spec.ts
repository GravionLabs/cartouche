// @vitest-environment jsdom
import {
  c4DiagramKind,
  parseC4Diagram,
  renderC4DiagramDiffSvg,
  renderC4DiagramSvg,
} from '@gravionlabs/cartouche-c4';
import { THEMES } from '@gravionlabs/cartouche-drawing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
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
/** The element that names it. */
const groupOf = (svg: string, name: string) =>
  all(svg, 'svg > g').find((g) =>
    [...g.querySelectorAll('text')].some((text) => text.textContent === name),
  )!;
const marksOf = (element: Element) =>
  [...element.querySelectorAll('[class^="mark-"]')].map((rect) => rect.getAttribute('class'));
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content)!;

const diagram = (body: string) =>
  parseC4Diagram(`kind: c4-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: customer, type: person, name: Customer, external: true }
  - { id: shop, type: boundary, name: Shop system }
  - { id: web, type: container, name: Web app, parent: shop }
  - { id: api, type: container, name: Order service, parent: shop }
  - { id: db, type: container, name: Database, shape: database, color: teal, parent: shop }
  - { id: legacy, type: container, name: Legacy, shape: queue, parent: shop }
relations:
  - { id: a, from: customer, to: web, text: Orders }
  - { id: b, from: web, to: api, text: Calls }
  - { id: c, from: api, to: legacy, text: Publishes }
`);
const NEW = diagram(`elements:
  - { id: customer, type: person, name: Customer, external: true }
  - { id: shop, type: boundary, name: Shop system }
  - { id: web, type: container, name: Web app, parent: shop }
  - { id: api, type: container, name: Order service, technology: .NET, parent: shop }
  - { id: db, type: container, name: Database, shape: database, color: teal, parent: shop }
  - { id: payments, name: Payments, external: true }
relations:
  - { id: a, from: customer, to: web, text: Orders }
  - { id: b, from: web, to: api, text: Calls }
  - { id: d, from: api, to: payments, text: Charges }
`);

describe('renderC4DiagramDiffSvg', () => {
  const svg = renderC4DiagramDiffSvg(OLD, NEW);

  it('marks what was added, removed and changed, and puts the removed back', () => {
    expect(marksOf(groupOf(svg, 'Payments'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Legacy'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Order service'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Web app'))).toEqual([]);
    expect(all(svg, '.legend')).toHaveLength(1);
    // The legend of the diagram explains what was put back too.
    expect(textOf(svg, 'Container: queue')).toBeDefined();
  });

  it('marks the lines, their signs and arrows, and mutes the rest', () => {
    const paths = all(svg, 'svg > path');
    const removed = paths.filter((p) => p.getAttribute('stroke-dasharray') === '3 3');

    expect(removed).toHaveLength(1);
    expect(removed[0]!.getAttribute('marker-end')).toBe('url(#removed-c4-arrow)');
    expect(paths.filter((p) => p.getAttribute('opacity') === '0.5')).toHaveLength(2);
    expect(all(svg, '.sign-added')).toHaveLength(3); // the system, the line and the legend
    expect(textOf(svg, 'Calls').getAttribute('fill')).toBe(THEMES.light.muted);
    expect(textOf(svg, 'Charges').getAttribute('fill')).toBe(THEMES.light.text);
    expect(textOf(svg, 'Web app').getAttribute('fill')).toBe(THEMES.light.muted);
    expect(textOf(svg, 'Payments').getAttribute('fill')).toBe(THEMES.light.text);
  });

  it('puts nothing into what is no boundary now', () => {
    const retyped = renderC4DiagramDiffSvg(
      diagram(`elements:
  - { id: p, type: boundary, name: Holder }
  - { id: c, name: Inner, parent: p }
relations: []
`),
      diagram(`elements:
  - { id: p, name: Holder }
relations: []
`),
    );

    expect(marksOf(groupOf(retyped, 'Inner'))).toEqual(['mark-removed']);
    const frame = groupOf(retyped, 'Holder').querySelector('[class^="mark-"]')!;
    // A card of its own size; with Inner inside it would have grown around it.
    expect(frame.getAttribute('width')).toBe('164');
  });

  it('says the changes in the text alternative, then what the new diagram shows', () => {
    const description = read(svg).querySelector('desc')!.textContent!;
    expect(description).toContain('added system "Payments"');
    expect(description).toContain('Order service uses Payments: Charges.');
    expect(description).not.toContain('Order service uses Legacy');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderC4DiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderC4DiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(c4DiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderC4DiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    fc.assert(
      fc.property(diagrams, diagrams, (a, b) => {
        expect(renderC4DiagramDiffSvg(a, b)).toContain('</svg>');
      }),
      RUNS,
    );
  }, 30_000);

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderC4DiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});
