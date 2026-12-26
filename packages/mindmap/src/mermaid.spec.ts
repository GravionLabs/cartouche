// @vitest-environment jsdom
import {
  type MindMap,
  type MindMapNode,
  mindMapKind,
  parseMindMap,
  renderMindMapMermaid,
} from '@gravionlabs/cartouche-mindmap';
import { describe, expect, it } from 'vitest';
import { chain, MAX_BRANCH_LEVELS } from './testing-depth';
import { read, type ReadNode } from './testing-mermaid';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

const node = (text: string, ...children: MindMapNode[]): MindMapNode => ({
  id: text,
  text,
  children,
});

const mindMap = (root: MindMapNode): MindMap => ({ ...mindMapKind.create('A'), root });

/** The labels as a tree of lists: a label, then its branches. */
type Tree = [string, ...Tree[]];
const labels = ({ label, children }: ReadNode): Tree => [label, ...children.map(labels)];

describe('renderMindMapMermaid', () => {
  const sample = mindMap(
    node(
      'Launch',
      node('Marketing', node('Website', node('Shop')), node('Announcement')),
      node('Support'),
    ),
  );

  it('writes a mindmap with the root and all branches in order', async () => {
    const written = renderMindMapMermaid(sample);
    expect(written).toBe(`mindmap
  n0["Launch"]
    n1["Marketing"]
      n2["Website"]
        n3["Shop"]
      n4["Announcement"]
    n5["Support"]
`);
    expect(labels(await read(written))).toEqual([
      'Launch',
      ['Marketing', ['Website', ['Shop']], ['Announcement']],
      ['Support'],
    ]);
  });

  it('leaves out name, description and colors', () => {
    const model = parseMindMap(
      'kind: mindmap\nversion: 1\nname: N\ndescription: D\nroot:\n  id: r\n  text: R\n  color: red\n',
    );
    expect(renderMindMapMermaid(model)).toBe('mindmap\n  n0["R"]\n');
  });

  it('writes the deepest tree a file can hold', async () => {
    let tree = await read(renderMindMapMermaid(chain(MAX_BRANCH_LEVELS)));
    let levels = 0;
    for (; tree.children.length > 0; levels += 1) tree = tree.children[0]!;
    expect(levels).toBe(MAX_BRANCH_LEVELS);
  });

  it('escapes special characters, and Mermaid reads them', async () => {
    const tree = await read(renderMindMapMermaid(mindMap(node(SPECIAL, node(SPECIAL)))));
    expect(labels(tree)).toEqual([SPECIAL, [SPECIAL]]);
  });

  it('keeps a text of several lines as one node', async () => {
    const written = renderMindMapMermaid(mindMap(node('R', node('one\ntwo\r\n\n  three'))));
    expect(written).toBe('mindmap\n  n0["R"]\n    n1["one two three"]\n');
    expect(labels(await read(written))).toEqual(['R', ['one two three']]);
  });

  it.each([
    ['- item', '#45; item'],
    ['+ item', '#43; item'],
    ['1. item', '1#46; item'],
    [' ', '#160;'],
    ['\n', '#160;'],
  ])('writes the text %j so that Mermaid draws it', async (value, escaped) => {
    const written = renderMindMapMermaid(mindMap(node(value)));
    expect(written).toBe(`mindmap\n  n0["${escaped}"]\n`);
    await read(written);
  });

  it.each([
    'mindmap',
    'x"]\n    n9["y',
    '"`**md**`"',
    ')cloud(',
    '{{a}}',
    '::icon(fa fa-book)',
    ':::urgent',
    '<br/>',
    '%% comment',
    '%%{init: {}}%%',
    '---\ntitle: x\n---',
    'style:#fff;',
  ])('is not broken by the text %j', async (value) => {
    const tree = await read(renderMindMapMermaid(mindMap(node(value, node(value), node('last')))));
    const shown = value.replace(/\s+/g, ' ');
    expect(labels(tree)).toEqual([shown, [shown], ['last']]);
  });

  it('is the content of the Mermaid exporter', async () => {
    const exporter = mindMapKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(sample, { baseName: 'launch' })).toEqual([
      {
        name: 'launch.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderMindMapMermaid(sample),
      },
    ]);
  });
});
