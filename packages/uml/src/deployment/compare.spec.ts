// @vitest-environment jsdom
import {
  deploymentDiagramKind,
  parseDeploymentDiagram,
  renderDeploymentDiagramDiffSvg,
  renderDeploymentDiagramSvg,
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
/** The size of the element that names it, as its mark frames it. */
const markSize = (svg: string, name: string) => {
  const rect = groupOf(svg, name).querySelector('[class^="mark-"]')!;
  return [rect.getAttribute('width'), rect.getAttribute('height')];
};
/** The teal of the light theme, which only the unchanged Database has. */
const teal = accentColor('teal', THEMES.light);
const textOf = (svg: string, content: string) =>
  all(svg, 'text').find((text) => text.textContent === content)!;

const diagram = (body: string) =>
  parseDeploymentDiagram(`kind: deployment-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: cluster, name: Cluster }
  - { id: api, type: artifact, name: api.jar, parent: cluster }
  - { id: old, type: artifact, name: legacy.jar, parent: cluster }
  - { id: db, name: Database, color: teal }
  - { id: web, type: artifact, name: web.war }
relations:
  - { id: a, kind: depends-on, from: web, to: api, label: reads }
  - { id: b, kind: communication-path, from: cluster, to: db }
  - { id: c, kind: depends-on, from: old, to: api }
`);
const NEW = diagram(`elements:
  - { id: cluster, name: Cluster }
  - { id: api, type: artifact, name: api.jar, description: REST, parent: cluster }
  - { id: db, name: Database, color: teal }
  - { id: web, type: artifact, name: web.war }
  - { id: cdn, name: CDN }
relations:
  - { id: a, kind: depends-on, from: web, to: api, label: reads }
  - { id: b, kind: communication-path, from: cluster, to: db }
  - { id: d, kind: communication-path, from: cdn, to: cluster, label: https }
`);

describe('renderDeploymentDiagramDiffSvg', () => {
  const svg = renderDeploymentDiagramDiffSvg(OLD, NEW);

  it('marks what was added, removed and changed, and puts the removed back', () => {
    expect(marksOf(groupOf(svg, 'CDN'))).toEqual(['mark-added']);
    expect(marksOf(groupOf(svg, 'legacy.jar'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(svg, 'api.jar'))).toEqual(['mark-changed']);
    expect(marksOf(groupOf(svg, 'Database'))).toEqual([]);
    expect(marksOf(groupOf(svg, 'Cluster'))).toEqual([]);
    expect(all(svg, '.legend')).toHaveLength(1);
  });

  it('marks the lines, their signs and arrows, and mutes the rest', () => {
    const paths = all(svg, 'svg > path');
    const removed = paths.filter((p) => p.getAttribute('stroke-dasharray') === '3 3');

    expect(removed).toHaveLength(1);
    expect(removed[0]!.getAttribute('marker-end')).toBe('url(#removed-deployment-arrow)');
    expect(paths.filter((p) => p.getAttribute('opacity') === '0.5')).toHaveLength(2);
    expect(all(svg, '.sign-added')).toHaveLength(3); // the node, the line and the legend
    expect(textOf(svg, 'reads').getAttribute('fill')).not.toBe(
      textOf(svg, 'https').getAttribute('fill'),
    );
    expect(textOf(svg, 'web.war').getAttribute('fill')).not.toBe(
      textOf(svg, 'CDN').getAttribute('fill'),
    );
    expect(svg).not.toContain(teal);
  });

  it('puts nothing into what is an artifact now', () => {
    const retyped = renderDeploymentDiagramDiffSvg(
      diagram(`elements:
  - { id: p, name: Holder }
  - { id: c, type: artifact, name: Inner, parent: p }
relations: []
`),
      diagram(`elements:
  - { id: p, type: artifact, name: Holder }
relations: []
`),
    );

    expect(marksOf(groupOf(retyped, 'Inner'))).toEqual(['mark-removed']);
    expect(marksOf(groupOf(retyped, 'Holder'))).toEqual(['mark-changed']);
    // An artifact of its own size; with Inner inside it would have grown around it.
    expect(markSize(retyped, 'Holder')).toEqual(['126', '52']);
  });

  it('says the changes in the text alternative', () => {
    expect(read(svg).querySelector('desc')!.textContent).toContain('added node "CDN"');
  });

  it('is the plain diagram without a difference', () => {
    expect(renderDeploymentDiagramDiffSvg(NEW, NEW, { theme: 'dark' })).toBe(
      renderDeploymentDiagramSvg(NEW, { theme: 'dark' }),
    );
    expect(deploymentDiagramKind.diffSvg!(NEW, NEW, {})).toBe(renderDeploymentDiagramSvg(NEW));
  });

  it('draws any two diagrams', () => {
    fc.assert(
      fc.property(diagrams, diagrams, (a, b) => {
        expect(renderDeploymentDiagramDiffSvg(a, b)).toContain('</svg>');
      }),
      RUNS,
    );
  });

  it.each(['light', 'dark'] as const)('matches the checked %s picture', async (theme) => {
    await expect(renderDeploymentDiagramDiffSvg(OLD, NEW, { theme })).toMatchFileSnapshot(
      `__snapshots__/diff-${theme}.svg`,
    );
  });
});
