// @vitest-environment jsdom
import {
  activityDiagramKind,
  parseActivityDiagram,
  renderActivityDiagramDiffSvg,
  renderActivityDiagramSvg,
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
/** The lane or node that names it. */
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

const diagram = (body: string) =>
  parseActivityDiagram(`kind: activity-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`lanes:
  - { id: sales, name: Sales }
  - { id: store, name: Store }
nodes:
  - { id: start, type: initial, lane: sales }
  - { id: check, name: Check, lane: sales }
  - { id: cancel, name: Cancel, lane: sales }
  - { id: pack, name: Pack, lane: store }
flows:
  - { id: a, from: start, to: check }
  - { id: b, from: check, to: pack, guard: ok }
  - { id: c, from: check, to: cancel, guard: no }
`);
const NEW = diagram(`lanes:
  - { id: sales, name: Sales }
  - { id: bank, name: Bank }
nodes:
  - { id: start, type: initial, lane: sales }
  - { id: check, name: Check, lane: sales }
  - { id: pack, name: Pack, lane: bank }
  - { id: pay, name: Pay, lane: bank }
flows:
  - { id: a, from: start, to: check }
  - { id: b, from: check, to: pack, guard: paid }
  - { id: d, from: pack, to: pay }
`);

describe('renderActivityDiagramDiffSvg', () => {
  const svg = renderActivityDiagramDiffSvg(OLD, NEW);

  it('puts back and marks what was removed, marks the rest and mutes what stayed', () => {
    expect(marksOf(groupOf(svg, 'Cancel'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Store'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Bank'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Pay'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Pack'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Check'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Sales'))).toEqual([]);
    expect(textOf(svg, 'Check').getAttribute('fill')).toBe('#67676c');
    expect(textOf(svg, 'Pack').getAttribute('fill')).toBe('#3c3c43');
  });

  it('marks the flows, with a sign, dashes what is removed and has a legend', () => {
    const lines = all(svg, 'svg > path');
    const strokes = lines.map((line) => [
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
    expect(svg).toContain('marker-end="url(#removed-activity-arrow)"');
    expect(svg).toContain('id="removed-activity-arrow"');
    // Lane, node and flow of each mark, with that of the legend.
    const signs = (mark: string) => all(svg, `g.sign-${mark}`).length;
    expect([signs('added'), signs('removed'), signs('changed')]).toEqual([4, 4, 3]);
    expect(all(svg, '.legend text').map((t) => t.textContent)).toEqual([
      'added',
      'removed',
      'changed',
    ]);
  });

  it('marks dots, diamonds and bars', () => {
    const shaped = renderActivityDiagramDiffSvg(
      diagram(''),
      diagram(`nodes:
  - { id: i, type: initial }
  - { id: d, type: decision, name: Which }
  - { id: f, type: fork }
  - { id: e, type: final }
`),
    );

    expect(all(shaped, '.mark-added')).toHaveLength(4);
    expect(textOf(shaped, 'Which').getAttribute('fill')).toBe('#3c3c43');
  });

  it('sums up the changes in its text alternative and describes the new state', () => {
    const desc = read(svg).querySelector('desc')!.textContent!;

    expect(desc).toMatch(/^\d+ changes: removed lane "Store"; added lane "Bank"; /);
    expect(desc).toContain('In the lane Bank: Pack and Pay.');
    expect(desc).not.toContain('In the lane Store');
  });

  const at = (id: string, name: string, lanes = '') =>
    diagram(
      `${lanes}nodes:\n  - { id: ${id}, name: ${name}, position: { x: 0, y: 0 }${lanes && ', lane: l'} }\n`,
    );

  it('lets a removed node stand where it was', () => {
    const kept = renderActivityDiagramDiffSvg(at('a', 'Old'), diagram(''));

    expect(boxOf(kept, 'Old')).toMatchObject({ x: 0, y: 0 });
  });

  it.each([
    ['', ''],
    [' in a lane', 'lanes:\n  - { id: l, name: Lane }\n'],
  ])('places a removed node anew when a new one stands where it was%s', (_, lanes) => {
    const covered = renderActivityDiagramDiffSvg(at('a', 'Old', lanes), at('b', 'New', lanes));

    expect(apart(boxOf(covered, 'Old'), boxOf(covered, 'New'))).toBe(true);
  });

  it('keeps apart a removed element and another with its id', () => {
    const reused = renderActivityDiagramDiffSvg(
      diagram('nodes:\n  - { id: x, name: Gone }\n'),
      diagram('lanes:\n  - { id: x, name: Area }\n'),
    );

    expect(marksOf(groupOf(reused, 'Gone'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(reused, 'Area'))).toEqual(['mark-added']);
  });

  it('joins no flow that names nothing to what is put back, and puts back no such flow', () => {
    const flows = (svg: string) => all(svg, 'svg > path').length;
    const dangling = 'flows:\n  - { id: f, from: a, to: x }\n';

    expect(
      flows(
        renderActivityDiagramDiffSvg(
          diagram('nodes:\n  - { id: a, name: A }\n  - { id: x, name: X }\n'),
          diagram(`nodes:\n  - { id: a, name: A }\n${dangling}`),
        ),
      ),
    ).toBe(0);
    expect(
      flows(
        renderActivityDiagramDiffSvg(
          diagram(`nodes:\n  - { id: a, name: A }\n${dangling}`),
          diagram('nodes:\n  - { id: a, name: A }\n  - { id: x, name: X }\n'),
        ),
      ),
    ).toBe(0);
  });

  it('is the plain diagram without a difference', () => {
    expect(renderActivityDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderActivityDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(activityDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderActivityDiagramSvg(NEW));
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderActivityDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});

describe('a removed note with a position', () => {
  it('leads to the removed element and gives up its place to what is new', () => {
    const header = 'kind: activity-diagram\nversion: 1\nname: A\n';
    const old = parseActivityDiagram(
      `${header}nodes:\n  - { id: a, type: action, name: Gone, position: { x: 600, y: 0 } }\nannotations:\n  - { id: n, type: note, text: About, to: a, position: { x: 0, y: 0 } }\n`,
    );
    const now = parseActivityDiagram(
      `${header}nodes:\n  - { id: b, type: action, name: Fresh, position: { x: 0, y: 0 } }\n`,
    );
    const svg = renderActivityDiagramDiffSvg(old, now);
    /** The corner of the card that has this text. */
    const corner = (text: string) => {
      const before = svg.slice(0, svg.indexOf(`>${text}<`));
      const card = before.slice(before.lastIndexOf('<g'));
      return /<rect x="([^"]+)" y="([^"]+)"/.exec(card)!.slice(1).join(' ');
    };

    expect(svg).toContain('class="mark-removed"');
    expect(corner('About')).not.toBe(corner('Fresh'));
  });
});
