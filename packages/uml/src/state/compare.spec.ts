// @vitest-environment jsdom
import {
  parseStateDiagram,
  renderStateDiagramDiffSvg,
  renderStateDiagramSvg,
  stateDiagramKind,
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
/** The state that names it. */
const groupOf = (svg: string, name: string) =>
  all(svg, 'svg > g').find((g) =>
    [...g.querySelectorAll('text')].some((text) => text.textContent === name),
  )!;
const marksOf = (element: Element) =>
  [...element.querySelectorAll('[class^="mark-"]')].map((rect) => rect.getAttribute('class'));
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content)!;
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
const inside = (a: Box, b: Box) =>
  a.x > b.x && a.y > b.y && a.x + a.width < b.x + b.width && a.y + a.height < b.y + b.height;

const diagram = (body: string) =>
  parseStateDiagram(`kind: state-diagram\nversion: 1\nname: Order\n${body}`);
const states = (...list: string[]) =>
  diagram(`states: [${list.map((s) => `{ ${s} }`).join(', ')}]\ntransitions: []\n`);

const OLD = diagram(`states:
  - { id: start, type: initial }
  - { id: open, name: Open }
  - { id: new, name: New, parent: open }
  - { id: checked, name: Checked, parent: open }
  - { id: paid, name: Paid }
  - { id: cancelled, name: Cancelled }
transitions:
  - { id: a, from: start, to: new }
  - { id: b, from: new, to: checked, trigger: check }
  - { id: c, from: open, to: paid, trigger: pay }
  - { id: d, from: open, to: cancelled, trigger: cancel }
`);
const NEW = diagram(`states:
  - { id: start, type: initial }
  - { id: open, name: Open }
  - { id: new, name: New, parent: open }
  - { id: checked, name: Checked }
  - { id: paid, name: Paid }
  - { id: shipped, name: Shipped }
transitions:
  - { id: a, from: start, to: new }
  - { id: b, from: new, to: checked, trigger: verify }
  - { id: c, from: open, to: paid, trigger: pay }
  - { id: e, from: paid, to: shipped, trigger: ship }
`);

describe('renderStateDiagramDiffSvg', () => {
  const svg = renderStateDiagramDiffSvg(OLD, NEW);

  it('puts back and marks what was removed, marks the rest and mutes what stayed', () => {
    expect(marksOf(groupOf(svg, 'Cancelled'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Shipped'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Checked'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Paid'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Open'))).toEqual([]);
    expect(textOf(svg, 'Paid').getAttribute('fill')).toBe('#67676c');
    expect(textOf(svg, 'Shipped').getAttribute('fill')).toBe('#3c3c43');
  });

  it('marks the transitions, with a sign, dashes what is removed and has a legend', () => {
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
    expect(svg).toContain('marker-end="url(#removed-state-arrow)"');
    expect(svg).toContain('id="removed-state-arrow"');
    // State and transition of each mark, with that of the legend.
    const signs = (mark: string) => all(svg, `g.sign-${mark}`).length;
    expect([signs('added'), signs('removed'), signs('changed')]).toEqual([3, 3, 3]);
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
  });

  it('marks dots and states with others inside', () => {
    const shaped = renderStateDiagramDiffSvg(
      states(),
      states(
        'id: o, name: Outer',
        'id: i, type: initial, parent: o',
        'id: f, type: final, parent: o',
      ),
    );

    expect(all(shaped, '.mark-added')).toHaveLength(3);
    expect(marksOf(groupOf(shaped, 'Outer'))).toEqual(['mark-added']);
  });

  it('sums up the changes in its text alternative and describes the new state', () => {
    const desc = read(svg).querySelector('desc')!.textContent!;

    expect(desc).toMatch(/^\d+ changes: removed state "Cancelled"; added state "Shipped"; /);
    expect(desc).toContain('In Open: New.');
  });

  it('lets a removed state stand where it was', () => {
    const kept = renderStateDiagramDiffSvg(
      states('id: a, name: Old, position: { x: 0, y: 0 }'),
      states(),
    );

    expect(boxOf(kept, 'Old')).toMatchObject({ x: 0, y: 0 });
  });

  it('places a removed state anew when a new one stands where it was', () => {
    const covered = renderStateDiagramDiffSvg(
      states('id: a, name: Old, position: { x: 0, y: 0 }'),
      states('id: b, name: Here, position: { x: 0, y: 0 }'),
    );

    expect(apart(boxOf(covered, 'Old'), boxOf(covered, 'Here'))).toBe(true);
  });

  it('puts removed states back into the removed state they lay in', () => {
    const gone = renderStateDiagramDiffSvg(
      states('id: p, name: Holder', 'id: a, name: Inner, parent: p'),
      states(),
    );

    expect(inside(boxOf(gone, 'Inner'), boxOf(gone, 'Holder'))).toBe(true);
  });

  it('drops the color of a state that did not change', () => {
    const red = 'id: a, name: Red, color: "#ff0000"';

    expect(renderStateDiagramDiffSvg(states(red), states(red, 'id: b, name: B'))).not.toContain(
      '#ff0000',
    );
    expect(renderStateDiagramDiffSvg(states(), states(red))).toContain('#ff0000');
  });

  it('keeps a state that lost all states inside at its position, with them in it', () => {
    const emptied = renderStateDiagramDiffSvg(
      states(
        'id: p, name: Holder',
        'id: a, name: Inner, parent: p',
        'id: b, name: Deeper, parent: a',
      ),
      states('id: p, name: Holder, position: { x: 300, y: 200 }'),
    );

    expect(boxOf(emptied, 'Holder')).toMatchObject({ x: 300, y: 200 });
    expect(inside(boxOf(emptied, 'Inner'), boxOf(emptied, 'Holder'))).toBe(true);
    expect(inside(boxOf(emptied, 'Deeper'), boxOf(emptied, 'Inner'))).toBe(true);
  });

  it('does not let a removed state widen its holder over another state', () => {
    const now = [
      'id: p, name: Holder',
      'id: k, name: Kept, parent: p, position: { x: 0, y: 0 }',
      'id: n, name: Neighbor, position: { x: 400, y: 0 }',
    ];
    const widened = renderStateDiagramDiffSvg(
      states(...now, 'id: a, name: Old, parent: p, position: { x: 800, y: 0 }'),
      states(...now),
    );

    expect(apart(boxOf(widened, 'Holder'), boxOf(widened, 'Neighbor'))).toBe(true);
    expect(inside(boxOf(widened, 'Old'), boxOf(widened, 'Holder'))).toBe(true);
  });

  it.each([
    ['below', 'x: 0, y: 114'],
    ['beside', 'x: 160, y: 0'],
  ])('makes room for a holder that grows towards a new state %s it', (_, at) => {
    const kept = [
      'id: p, name: Holder',
      'id: k, name: Kept, parent: p, position: { x: 0, y: 0 }',
      'id: n, name: Neighbor, position: { x: 220, y: 0 }',
    ];
    const grown = renderStateDiagramDiffSvg(
      states(...kept, `id: a, name: Old, parent: p, position: { ${at} }`),
      states(...kept, `id: b, name: New, position: { ${at} }`),
    );

    for (const name of ['New', 'Neighbor']) {
      expect(apart(boxOf(grown, 'Holder'), boxOf(grown, name))).toBe(true);
    }
    expect(inside(boxOf(grown, 'Old'), boxOf(grown, 'Holder'))).toBe(true);
    expect(inside(boxOf(grown, 'Kept'), boxOf(grown, 'Holder'))).toBe(true);
    expect(apart(boxOf(grown, 'Old'), boxOf(grown, 'Kept'))).toBe(true);
  });

  it('keeps apart a removed state and another with its id, and no transition to nothing', () => {
    const reused = renderStateDiagramDiffSvg(
      states('id: x, name: Gone'),
      diagram('states:\n  - { id: a, name: A }\ntransitions:\n  - { id: x, from: a, to: x }\n'),
    );

    expect(marksOf(groupOf(reused, 'Gone'))).toEqual(['mark-removed']);
    expect(all(reused, 'svg > path')).toHaveLength(0);
  });

  it('is the plain diagram without a difference', () => {
    expect(renderStateDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderStateDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(stateDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderStateDiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    fc.assert(
      fc.property(diagrams, diagrams, (a, b) => {
        expect(renderStateDiagramDiffSvg(a, b)).toContain('</svg>');
      }),
      RUNS,
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderStateDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});
