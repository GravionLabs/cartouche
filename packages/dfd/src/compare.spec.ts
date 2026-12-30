// @vitest-environment jsdom
import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  parseDataFlowDiagram,
  renderDataFlowDiagramDiffSvg,
  renderDataFlowDiagramSvg,
} from '@gravionlabs/cartouche-dfd';
import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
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
const textsIn = (part: Element) =>
  [...part.querySelectorAll('text')].map(({ textContent }) => textContent);
/** The mark of the element with a name. */
const markOf = (svg: string, name: string) =>
  all(svg, 'svg > g')
    .find((group) => textsIn(group)[0] === name)!
    .querySelector('[class^="mark-"]')
    ?.getAttribute('class') ?? null;
/** The lines of the flows: how thick, with which arrow and whether dashed. */
const linesIn = (svg: string) =>
  all(svg, 'svg > path').map((line) => [
    line.getAttribute('stroke-width'),
    line.getAttribute('marker-end'),
    line.getAttribute('stroke-dasharray'),
  ]);

const diagram = (body: string): DataFlowDiagram =>
  parseDataFlowDiagram(`kind: data-flow-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`direction: left-right
elements:
  - { id: user, type: external, name: User }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: web, name: Web, parent: cloud }
  - { id: db, type: store, name: Orders, parent: cloud }
  - { id: mail, type: external, name: Mail }
flows:
  - { id: a, from: user, to: web, text: order }
  - { id: b, from: web, to: db }
  - { id: c, from: web, to: mail, text: receipt }
`);
const NEW = diagram(`direction: left-right
elements:
  - { id: user, type: external, name: User }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: web, name: Web, parent: cloud }
  - { id: db, type: store, name: Orders }
  - { id: log, type: store, name: Log, parent: cloud }
flows:
  - { id: a, from: user, to: web, text: order }
  - { id: b, from: web, to: db }
  - { id: d, from: web, to: log }
`);

describe('renderDataFlowDiagramDiffSvg', () => {
  const svg = renderDataFlowDiagramDiffSvg(OLD, NEW);

  it('shows both states with the mark of each element', () => {
    expect(['Log', 'Mail', 'Orders', 'Web', 'Cloud'].map((name) => markOf(svg, name))).toEqual([
      'mark-added',
      'mark-removed',
      'mark-changed',
      null,
      null,
    ]);
    expect(all(svg, 'g.legend')).toHaveLength(1);
  });

  it('marks the flows, and keeps those that cross a boundary thick', () => {
    expect(linesIn(svg)).toEqual([
      // a: kept
      ['3', 'url(#dfd-crossing)', null],
      // b: crosses now
      ['3', 'url(#changed-dfd-crossing)', null],
      // c: removed, and crossed before
      ['3', 'url(#removed-dfd-crossing)', '3 3'],
      // d: added
      ['2', 'url(#added-dfd-arrow)', null],
    ]);
  });

  it('draws a removed flow as it crossed before, also when its id is used again', () => {
    const body = (elements: string, flows: string) =>
      diagram(`elements:
  - { id: cloud, type: boundary, name: Cloud }
  - { id: a, name: A }
  - { id: b, name: B${elements} }
flows: [${flows}]
`);
    // Inside then and outside now, and the other way round.
    const inside = body(', parent: cloud', '{ id: f, from: a, to: b }');
    const outside = body('', '{ id: f, from: a, to: b }');
    const without = (from: DataFlowDiagram, to: DataFlowDiagram) =>
      linesIn(renderDataFlowDiagramDiffSvg(from, { ...to, flows: [] })).map(([width]) => width);
    expect(without(inside, outside)).toEqual(['3']);
    expect(without(outside, inside)).toEqual(['2']);

    const reused = {
      ...outside,
      elements: [...outside.elements, { ...outside.elements[1]!, id: 'f' }],
    };
    expect(without(inside, reused)).toEqual(['3']);
  });

  it('does not put anything into what is no boundary', () => {
    const odd = diagram(`elements:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, parent: a, position: { x: 400, y: 0 } }
`);
    const drawn = renderDataFlowDiagramDiffSvg(odd, { ...odd, name: 'Other' });
    const at = (name: string) =>
      all(drawn, 'svg > g')
        .find((group) => textsIn(group)[0] === name)!
        .querySelector('rect')!
        .getAttribute('x');
    expect([at('A'), at('B')]).toEqual(['0', '400']);
  });

  it('says the changes in the text alternative, then what the new diagram shows', () => {
    const description = read(svg).querySelector('desc')!.textContent!;
    expect(description).toContain('added store "Log"');
    expect(description).toContain('changed flow "Web → Orders"');
    expect(description).toContain('Flow from Web to Orders across the trust boundary Cloud.');
    expect(description).not.toContain('Flow from Web to Mail');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderDataFlowDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderDataFlowDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(dataFlowDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderDataFlowDiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    fc.assert(
      fc.property(diagrams, diagrams, (from, to) => {
        const drawn = renderDataFlowDiagramDiffSvg(from, to);
        expect(read(drawn).querySelector('parsererror')).toBeNull();
      }),
      RUNS,
    );
  }, 30_000);

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderDataFlowDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `../../../testdata/data-flow-diagram/compared.${theme}.svg`,
    );
  });
});
