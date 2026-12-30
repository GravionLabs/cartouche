// @vitest-environment jsdom
import {
  mindMapKind,
  parseMindMap,
  renderMindMapDiffSvg,
  renderMindMapSvg,
} from '@gravionlabs/cartouche-mindmap';
import { describe, expect, it } from 'vitest';
import launch from './testing/launch.mindmap.yaml?raw';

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
/** The mark of the card with this text, or `null` for one without. */
const markOf = (svg: string, text: string) =>
  all(svg, 'svg > g')
    .find((g) => g.querySelector('text')?.textContent === text)!
    .querySelector('[class^="mark-"]')
    ?.getAttribute('class') ?? null;

const map = (root: string) =>
  parseMindMap(`kind: mindmap\nversion: 1\nname: Trip\nroot: ${root}\n`);

const OLD = map(`
  id: r
  text: Trip
  children:
    - { id: a, text: Pack, children: [{ id: a1, text: Bags }, { id: a2, text: Keys }] }
    - { id: b, text: Book }`);
/** `Pack` is gone, but `Keys` went to `Book`; `Pay` is new. */
const NEW = map(`
  id: r
  text: Trip
  children:
    - { id: b, text: Book, children: [{ id: a2, text: Keys }] }
    - { id: c, text: Pay }`);

describe('renderMindMapDiffSvg', () => {
  it.each(['light', 'dark'] as const)('draws a comparison in %s as stored', async (theme) => {
    const from = parseMindMap(launch);
    const [first, second, ...rest] = from.root.children;
    const to = {
      ...from,
      root: {
        ...from.root,
        children: [
          { ...second!, text: 'Renamed', children: [...second!.children, first!] },
          // One branch is removed, with all below it.
          ...rest.slice(1),
          { id: 'new', text: 'Added', children: [] },
        ],
      },
    };
    const svg = renderMindMapDiffSvg(from, to, { theme });

    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(`testing/__snapshots__/launch-diff-${theme}.svg`);
  });

  it('puts what was removed back and marks every change, with a legend', () => {
    const svg = renderMindMapDiffSvg(OLD, NEW);

    expect(markOf(svg, 'Pack')).toBe('mark-removed');
    expect(markOf(svg, 'Bags')).toBe('mark-removed');
    expect(markOf(svg, 'Pay')).toBe('mark-added');
    expect(markOf(svg, 'Keys')).toBe('mark-changed');
    expect(markOf(svg, 'Book')).toBeNull();
    // A topic that moved away is drawn once, in its new place.
    expect(all(svg, 'text').filter((t) => t.textContent === 'Keys')).toHaveLength(1);
    expect(all(svg, '.legend')).toHaveLength(1);
    expect(read(svg).querySelector('desc')!.textContent).toBe(
      '4 changes: removed topic "Pack"; removed topic "Bags"; added topic "Pay"; ' +
        'changed topic "Keys". 3 topics in 2 branches.',
    );
  });

  it('keeps the colors of the branches, whatever was removed before them', () => {
    const strokes = (svg: string) =>
      all(svg, 'svg > path[opacity]').map((p) => p.getAttribute('stroke'));
    const to = { ...OLD, root: { ...OLD.root, children: OLD.root.children.slice(1) } };

    // `Book` is now the first branch and has the first color of the palette.
    expect(strokes(renderMindMapDiffSvg(OLD, to))).toEqual(
      all(renderMindMapSvg(to), 'svg > path').map((p) => p.getAttribute('stroke')),
    );
  });

  it('draws an old root that was removed below the new one', () => {
    const to = map('{ id: top, text: Year }');
    const svg = renderMindMapDiffSvg(map('{ id: r, text: Trip }'), to);

    expect(markOf(svg, 'Year')).toBe('mark-added');
    expect(markOf(svg, 'Trip')).toBe('mark-removed');
  });

  it('is the picture of the new map without a difference', () => {
    expect(renderMindMapDiffSvg(OLD, OLD, { theme: 'dark' })).toBe(
      renderMindMapSvg(OLD, { theme: 'dark' }),
    );
    expect(mindMapKind.diffSvg!(OLD, NEW, {})).toBe(renderMindMapDiffSvg(OLD, NEW));
  });
});

describe('the notes of a comparison of mind maps', () => {
  it('do not mark a new topic that has the id of a removed note', () => {
    const old = mindMapKind.parse(
      'kind: mindmap\nversion: 1\nname: Trip\nroot: { id: r, text: Trip }\n' +
        'annotations:\n  - { id: x, type: note, text: Gone, to: r }\n',
    ).model;
    const now = map('{ id: r, text: Trip, children: [{ id: x, text: Pay }] }');
    const svg = renderMindMapDiffSvg(old, now);

    expect(markOf(svg, 'Pay')).toBe('mark-added');
    expect(markOf(svg, 'Gone')).toBe('mark-removed');
  });
});
