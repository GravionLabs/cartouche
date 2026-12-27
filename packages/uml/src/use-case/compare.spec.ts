// @vitest-environment jsdom
import {
  parseUseCaseDiagram,
  renderUseCaseDiagramDiffSvg,
  renderUseCaseDiagramSvg,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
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
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content)!;
/** The frame of a system, or the box around the ellipse of a use case. */
const boxOf = (svg: string, name: string) => {
  const group = groupOf(svg, name);
  const ellipse = group.querySelector('ellipse');
  const value = (element: Element, attribute: string) => Number(element.getAttribute(attribute));
  if (ellipse) {
    const [cx, cy, rx, ry] = ['cx', 'cy', 'rx', 'ry'].map((a) => value(ellipse, a));
    return { x: cx! - rx!, y: cy! - ry!, width: 2 * rx!, height: 2 * ry! };
  }
  const rect = group.querySelector('rect')!;
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((a) => value(rect, a));
  return { x: x!, y: y!, width: width!, height: height! };
};
type Box = ReturnType<typeof boxOf>;
const apart = (a: Box, b: Box) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const inside = (a: Box, b: Box) =>
  a.x > b.x && a.y > b.y && a.x + a.width < b.x + b.width && a.y + a.height < b.y + b.height;

const diagram = (body: string) =>
  parseUseCaseDiagram(`kind: use-case-diagram\nversion: 1\nname: Shop\n${body}`);
const elements = (...list: string[]) =>
  diagram(`elements: [${list.map((s) => `{ ${s} }`).join(', ')}]\nrelations: []\n`);

const OLD = diagram(`elements:
  - { id: buyer, type: actor, name: Buyer }
  - { id: clerk, type: actor, name: Clerk }
  - { id: shop, type: system, name: Shop }
  - { id: browse, name: Browse, parent: shop }
  - { id: pay, name: Pay, parent: shop }
  - { id: log, name: Log in, parent: shop }
relations:
  - { id: a, kind: association, from: buyer, to: browse }
  - { id: b, kind: include, from: browse, to: log }
  - { id: c, kind: association, from: buyer, to: pay, label: once }
  - { id: d, kind: association, from: clerk, to: pay }
`);
const NEW = diagram(`elements:
  - { id: buyer, type: actor, name: Buyer }
  - { id: admin, type: actor, name: Admin }
  - { id: shop, type: system, name: Shop }
  - { id: browse, name: Browse, parent: shop }
  - { id: pay, name: Pay, parent: shop }
  - { id: log, name: Log in }
relations:
  - { id: a, kind: association, from: buyer, to: browse }
  - { id: b, kind: include, from: browse, to: log }
  - { id: c, kind: association, from: buyer, to: pay, label: twice }
  - { id: e, kind: generalization, from: admin, to: buyer }
`);

describe('renderUseCaseDiagramDiffSvg', () => {
  const svg = renderUseCaseDiagramDiffSvg(OLD, NEW);

  it('puts back and marks what was removed, marks the rest and mutes what stayed', () => {
    expect(marksOf(groupOf(svg, 'Clerk'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Admin'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Log in'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Buyer'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Browse'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Shop'))).toEqual([]);
    for (const name of ['Buyer', 'Browse', 'Shop']) {
      expect(textOf(svg, name).getAttribute('fill')).toBe('#67676c');
    }
    expect(textOf(svg, 'Admin').getAttribute('fill')).toBe('#3c3c43');
  });

  it('marks the relations, with a sign, dashes what is removed and has a legend', () => {
    const strokes = all(svg, 'svg > path').map((line) => [
      line.getAttribute('stroke'),
      line.getAttribute('stroke-dasharray'),
    ]);

    expect(strokes).toEqual(
      expect.arrayContaining([
        ['#9a6700', null],
        ['#c62828', '3 3'],
        ['#1a7f37', null],
      ]),
    );
    expect(svg).toContain('marker-end="url(#added-use-case-triangle)"');
    expect(svg).toContain('id="added-use-case-triangle"');
    // Element and relation of each mark, with that of the legend.
    const signs = (mark: string) => all(svg, `g.sign-${mark}`).length;
    expect([signs('added'), signs('removed'), signs('changed')]).toEqual([3, 3, 3]);
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
  });

  it('dashes a removed «include» more closely than one that stays', () => {
    const link = 'elements: [{ id: a, name: A }, { id: b, name: B }]\n';
    const include = `${link}relations: [{ id: i, kind: include, from: a, to: b }]\n`;
    const dashes = (svg: string) =>
      all(svg, 'svg > path').map((line) => line.getAttribute('stroke-dasharray'));

    expect(
      dashes(renderUseCaseDiagramDiffSvg(diagram(include), diagram(`${link}relations: []\n`))),
    ).toEqual(['3 3']);
    expect(
      dashes(renderUseCaseDiagramDiffSvg(diagram(`${link}relations: []\n`), diagram(include))),
    ).toEqual(['6 4']);
  });

  it('marks a system, also one with use cases in it', () => {
    const added = renderUseCaseDiagramDiffSvg(
      elements(),
      elements('id: s, type: system, name: Holder', 'id: u, name: Inner, parent: s'),
    );

    expect(marksOf(groupOf(added, 'Holder'))).toEqual(['mark-added']);
  });

  it('sums up the changes in its text alternative and describes the new state', () => {
    const desc = read(svg).querySelector('desc')!.textContent!;

    expect(desc).toMatch(/^\d+ changes: removed actor "Clerk"; added actor "Admin"; /);
    const plain = read(renderUseCaseDiagramSvg(NEW)).querySelector('desc')!.textContent!;
    expect(desc.endsWith(plain)).toBe(true);
  });

  it('lets a removed use case stand where it was', () => {
    const kept = renderUseCaseDiagramDiffSvg(
      elements('id: a, name: Old, position: { x: 0, y: 0 }'),
      elements(),
    );

    expect(boxOf(kept, 'Old')).toMatchObject({ x: 0, y: 0 });
  });

  it('places a removed use case anew when a new one stands where it was', () => {
    const covered = renderUseCaseDiagramDiffSvg(
      elements('id: a, name: Old, position: { x: 0, y: 0 }'),
      elements('id: b, name: Here, position: { x: 0, y: 0 }'),
    );

    expect(apart(boxOf(covered, 'Old'), boxOf(covered, 'Here'))).toBe(true);
  });

  it('puts a removed use case back into its removed system', () => {
    const gone = renderUseCaseDiagramDiffSvg(
      elements('id: s, type: system, name: Holder', 'id: a, name: Inner, parent: s'),
      elements(),
    );

    expect(inside(boxOf(gone, 'Inner'), boxOf(gone, 'Holder'))).toBe(true);
  });

  it('keeps a system that lost all use cases at its position, with them in it', () => {
    const emptied = renderUseCaseDiagramDiffSvg(
      elements('id: s, type: system, name: Holder', 'id: a, name: Inner, parent: s'),
      elements('id: s, type: system, name: Holder, position: { x: 300, y: 200 }'),
    );

    expect(boxOf(emptied, 'Holder')).toMatchObject({ x: 300, y: 200 });
    expect(inside(boxOf(emptied, 'Inner'), boxOf(emptied, 'Holder'))).toBe(true);
  });

  it('puts nothing into what was a system and is none anymore', () => {
    const retyped = renderUseCaseDiagramDiffSvg(
      elements(
        'id: s, type: system, name: Holder',
        'id: a, name: Inner, parent: s, position: { x: 0, y: 0 }',
      ),
      elements('id: s, type: actor, name: Holder, position: { x: 0, y: 0 }'),
    );

    expect(marksOf(groupOf(retyped, 'Inner'))).toEqual(['mark-removed']);
    // It gives up the place where the actor stands now, as it does not lie in it.
    expect(apart(boxOf(retyped, 'Inner'), boxOf(retyped, 'Holder'))).toBe(true);
  });

  it('drops the color of an element that did not change', () => {
    const red = 'id: a, name: Red, color: "#ff0000"';

    expect(
      renderUseCaseDiagramDiffSvg(elements(red), elements(red, 'id: b, name: B')),
    ).not.toContain('#ff0000');
    expect(renderUseCaseDiagramDiffSvg(elements(), elements(red))).toContain('#ff0000');
  });

  it('keeps apart a removed element and another with its id, and no relation to nothing', () => {
    const reused = renderUseCaseDiagramDiffSvg(
      elements('id: x, name: Gone'),
      diagram(
        'elements:\n  - { id: a, name: A }\nrelations:\n  - { id: x, kind: include, from: a, to: x }\n',
      ),
    );

    expect(marksOf(groupOf(reused, 'Gone'))).toEqual(['mark-removed']);
    expect(all(reused, 'svg > path')).toHaveLength(0);
  });

  it('is the plain diagram without a difference', () => {
    expect(renderUseCaseDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderUseCaseDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(useCaseDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderUseCaseDiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    // The texts of a line are placed along all of it: positions stay on a canvas of a normal size.
    const near = diagrams.map((d) => ({
      ...d,
      elements: d.elements.map((e) =>
        e.position ? { ...e, position: { x: e.position.x % 2000, y: e.position.y % 2000 } } : e,
      ),
    }));
    fc.assert(
      fc.property(near, near, (a, b) => {
        expect(renderUseCaseDiagramDiffSvg(a, b)).toContain('</svg>');
      }),
      RUNS,
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderUseCaseDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});
