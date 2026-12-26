// @vitest-environment jsdom
import {
  layoutMindMap,
  mindMapKind,
  parseMindMap,
  renderMindMapSvg,
} from '@gravionlabs/cartouche-mindmap';
import { describe, expect, it } from 'vitest';
import launch from './testing/launch.mindmap.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
}
declare const DOMParser: new () => {
  parseFromString(
    text: string,
    type: 'image/svg+xml',
  ): {
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const textsOf = (svg: string) => [...read(svg).querySelectorAll('text')].map((t) => t.textContent);

const map = parseMindMap(launch);

describe('renderMindMapSvg', () => {
  it.each(['light', 'dark'] as const)('draws the sample in %s as stored', async (theme) => {
    const svg = renderMindMapSvg(map, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(`testing/__snapshots__/launch-${theme}.svg`);
  });

  it('draws light without a theme', () => {
    expect(renderMindMapSvg(map)).toBe(renderMindMapSvg(map, { theme: 'light' }));
  });

  it('draws every node and a line to each but the root, in the color of its branch', () => {
    const svg = renderMindMapSvg(map);
    expect([...read(svg).querySelectorAll('rect[rx]')]).toHaveLength(
      layoutMindMap(map).elements.size,
    );
    const strokes = [...read(svg).querySelectorAll('svg > path')].map((p) =>
      p.getAttribute('stroke'),
    );
    expect(strokes).toHaveLength(layoutMindMap(map).routes.size);
    // Marketing is blue and hands it to the website; the announcement has its own.
    expect(strokes.slice(0, 4)).toEqual(['#6187c5', '#6187c5', '#aa3366', '#aa3366']);
    expect(textsOf(svg)).toContain('Legal <terms> & "conditions"');
  });

  it('has the name, the text alternative and ids with the prefix', () => {
    const document = read(renderMindMapSvg(map, { idPrefix: 'p-' }));
    expect(document.querySelector('title')).toMatchObject({
      id: 'p-title',
      textContent: 'Product launch',
    });
    expect(document.querySelector('desc')!.textContent).toBe(
      'What is left to do before the release. 12 topics in 5 branches.',
    );
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(ids).toEqual(['p-title', 'p-desc']);
  });

  it('draws a map of its root alone', () => {
    const svg = renderMindMapSvg(mindMapKind.create('A'));
    expect(textsOf(svg)).toEqual(['A']);
    expect(read(svg).querySelector('desc')!.textContent).toBe(
      'A mind map with only its topic in the middle.',
    );
  });

  it('is what the kind draws and lays out', () => {
    expect(mindMapKind.svg(map, { theme: 'dark' })).toBe(renderMindMapSvg(map, { theme: 'dark' }));
    expect(mindMapKind.layout(map)).toEqual(layoutMindMap(map));
  });
});
