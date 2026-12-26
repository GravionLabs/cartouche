// @vitest-environment jsdom
// Mermaid needs a document.
import {
  type MindMap,
  type MindMapNode,
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  parseMindMap,
  renderMindMapMarkdown,
  renderMindMapMermaid,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips, RUNS, text } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';
import { outline, read } from './testing-mermaid';

describe('mind map file, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMap);
  itRefusesBadInput(
    mindMaps,
    parseMindMap,
    serializeMindMap,
    { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('mind map JSON, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMapJson);
});

/** The mind map with these texts in turn, also ones of only white space or empty. */
function renamed(model: MindMap, texts: readonly string[]): MindMap {
  let count = 0;
  const node = (of: MindMapNode): MindMapNode => ({
    ...of,
    text: texts[count++ % texts.length]!,
    children: of.children.map(node),
  });
  return { ...model, name: texts[0]!, description: texts[1]!, root: node(model.root) };
}

const anyTexts = fc.tuple(mindMaps, fc.array(text, { minLength: 2, maxLength: 5 }));

describe('mind map Mermaid, property-based', () => {
  it('gives Mermaid text that it parses to the same tree, for any mind map', async () => {
    await fc.assert(
      fc.asyncProperty(anyTexts, async ([generated, texts]) => {
        for (const model of [generated, renamed(generated, texts)]) {
          const tree = await read(renderMindMapMermaid(model));
          expect(outline(tree, (n) => n.children)).toEqual(outline(model.root, (n) => n.children));
        }
      }),
      RUNS,
    );
  }, 600_000);
});

describe('mind map Markdown, property-based', () => {
  it('writes one line for each node, indented as the node lies, for any texts', () => {
    fc.assert(
      fc.property(anyTexts, ([generated, texts]) => {
        const model = renamed(generated, texts);
        // Without the description, the page is the heading, a blank line and the list.
        const page = renderMindMapMarkdown({ ...model, description: '' });
        const [, , ...list] = page.slice(0, -1).split('\n');
        expect(list.map((line) => line.indexOf('- ') / 2)).toEqual(
          outline(model.root, (n) => n.children),
        );
        // Nothing within an item starts a list, a heading or a rule of its own.
        for (const line of list) expect(line).not.toMatch(/^ *- ([-+=#>*_`~|<]|\d+[.)]|$)/);
      }),
      RUNS,
    );
  });
});
