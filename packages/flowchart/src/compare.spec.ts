// @vitest-environment jsdom
import { THEMES } from '@gravionlabs/cartouche-drawing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { renderFlowchartDiffSvg } from './compare';
import { flowchartKind } from './kind';
import { parseFlowchart } from './parse';
import { renderFlowchartSvg } from './svg';
import { RUNS } from './testing-arbitraries';
import { flowcharts } from './testing-diagrams';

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

const flowchart = (body: string) =>
  parseFlowchart(`kind: flowchart\nversion: 1\nname: Order\n${body}`);

const OLD = flowchart(`nodes:
  - { id: wh, type: group, text: Warehouse }
  - { id: pack, text: Pack, parent: wh }
  - { id: stock, shape: database, text: Stock, parent: wh }
  - { id: check, shape: decision, text: In stock? }
  - { id: done, shape: terminator, text: Done, position: { x: 0, y: 600 } }
lines:
  - { id: a, from: check, to: pack, text: 'yes' }
  - { id: b, from: pack, to: stock }
  - { id: c, from: pack, to: done }
`);
const NEW = flowchart(`nodes:
  - { id: wh, type: group, text: Warehouse }
  - { id: pack, text: Pack }
  - { id: check, shape: decision, text: In stock? }
  - { id: done, shape: terminator, text: Done, position: { x: 0, y: 700 } }
  - { id: mail, text: Mail }
lines:
  - { id: a, from: check, to: pack, text: 'yes', style: thick }
  - { id: c, from: pack, to: done }
  - { id: d, from: done, to: mail, arrow: both }
`);

const diff = (from = OLD, to = NEW, positions = false) =>
  flowchartKind.diff!(from, to, { positions });
const draw = (from = OLD, to = NEW) => flowchartKind.diffSvg!(from, to, {});

describe('the comparison of flowcharts in words', () => {
  it('matches nodes, groups and lines by id and counts the positions', () => {
    expect(diff()).toEqual({
      positionsChanged: 1,
      changes: [
        { change: 'removed', element: 'node', name: 'Stock', id: 'stock' },
        { change: 'added', element: 'node', name: 'Mail', id: 'mail' },
        {
          change: 'changed',
          element: 'node',
          name: 'Pack',
          id: 'pack',
          fields: [{ field: 'parent', old: 'wh', new: null }],
        },
        { change: 'removed', element: 'line', name: 'Pack → Stock', id: 'b' },
        { change: 'added', element: 'line', name: 'Done → Mail', id: 'd' },
        {
          change: 'changed',
          element: 'line',
          name: 'In stock? → Pack',
          id: 'a',
          fields: [{ field: 'style', old: null, new: 'thick' }],
        },
      ],
    });
  });

  it('reports the fields of the diagram, of a group and of a node, and lists positions', () => {
    const changed = flowchart(`direction: left-right
nodes:
  - { id: wh, type: group, text: Store, color: teal }
  - { id: pack, shape: subprocess, text: Pack, parent: wh, position: { x: 5, y: 5 } }
lines: []
`);
    const old = flowchart(`nodes:
  - { id: wh, type: group, text: Warehouse }
  - { id: pack, text: Pack, parent: wh, position: { x: 1, y: 1 } }
lines: []
`);

    expect(
      diff(old, changed, true).changes.map(({ element, fields }) => [element, fields]),
    ).toEqual([
      ['diagram', [{ field: 'direction', old: null, new: 'left-right' }]],
      [
        'group',
        [
          { field: 'text', old: 'Warehouse', new: 'Store' },
          { field: 'color', old: null, new: 'teal' },
        ],
      ],
      [
        'node',
        [
          { field: 'shape', old: null, new: 'subprocess' },
          { field: 'position', old: { x: 1, y: 1 }, new: { x: 5, y: 5 } },
        ],
      ],
    ]);
  });

  it('ignores the order of nodes and lines', () => {
    const reversed = { ...OLD, nodes: [...OLD.nodes].reverse(), lines: [...OLD.lines].reverse() };

    expect(diff(OLD, reversed)).toEqual({ changes: [], positionsChanged: 0 });
  });
});

describe('the comparison of flowcharts as a picture', () => {
  it('marks what was added, removed and changed, and puts the removed back', () => {
    const svg = draw();

    expect(marksOf(groupOf(svg, 'Mail'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'Stock'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Pack'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'In stock?'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Warehouse'))).toEqual([]);
    expect(all(svg, '.legend')).toHaveLength(1);
    expect(read(svg).querySelector('desc')!.textContent).toContain('removed node "Stock"');
  });

  it('marks the lines with their arrows and mutes the rest', () => {
    const svg = draw();
    const paths = all(svg, 'svg > path');
    const attribute = (name: string) => paths.map((path) => path.getAttribute(name));

    expect(attribute('stroke-dasharray').filter((dashes) => dashes === '3 3')).toHaveLength(1);
    // Only the line `c` did not change.
    expect(attribute('opacity').filter((opacity) => opacity === '0.5')).toHaveLength(1);
    expect(attribute('marker-start')).toContain('url(#added-flowchart-arrow-start)');
    expect(attribute('marker-end')).toContain('url(#removed-flowchart-arrow)');
    expect(groupOf(svg, 'Done').querySelector('text')!.getAttribute('fill')).toBe(
      THEMES.light.muted,
    );
  });

  it('puts nothing into what is no group now', () => {
    const svg = draw(
      flowchart(`nodes:
  - { id: p, type: group, text: Holder }
  - { id: c, text: Inner, parent: p }
lines: []
`),
      flowchart('nodes:\n  - { id: p, text: Holder }\nlines: []\n'),
    );

    expect(marksOf(groupOf(svg, 'Inner'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'Holder'))).toEqual(['mark-changed']);
    const frame = groupOf(svg, 'Holder').querySelector('[class^="mark-"]')!;
    // A card of its own size; with Inner inside it would have grown around it.
    expect([frame.getAttribute('width'), frame.getAttribute('height')]).toEqual(['120', '38']);
  });

  it('is the picture of the export without a difference', () => {
    expect(flowchartKind.diffSvg!(NEW, NEW, { theme: 'dark' })).toBe(
      renderFlowchartSvg(NEW, { theme: 'dark' }),
    );
  });

  it('draws any two flowcharts', () => {
    fc.assert(
      fc.property(flowcharts, flowcharts, (a, b) => {
        expect(flowchartKind.diffSvg!(a, b, {})).toContain('</svg>');
      }),
      RUNS,
    );
  });
});

describe('the comparison of flowcharts with annotations', () => {
  const chart = (extra: string) =>
    parseFlowchart(`kind: flowchart\nversion: 1\nname: A\nnodes:\n  - {id: a, text: A}\n${extra}`);

  it('shows those of the newer one, and gives what was removed none of their targets', () => {
    const from = chart('  - {id: b, text: Old}\n');
    const to = chart('annotations:\n  - {id: n, type: note, text: Kept, to: b}\n');

    const svg = renderFlowchartDiffSvg(from, to);

    expect(svg).toContain('>Kept<');
    expect(svg).toContain('>Old<');
    expect(svg).not.toContain('stroke-dasharray="4 3"');
  });
});
