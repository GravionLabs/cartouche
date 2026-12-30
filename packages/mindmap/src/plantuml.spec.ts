import {
  type MindMap,
  type MindMapNode,
  mindMapKind,
  parseMindMap,
  renderMindMapPlantUml,
} from '@gravionlabs/cartouche-mindmap';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../testdata/mindmap/launch.mindmap.yaml?raw';
import { nonEmpty, RUNS } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';
import { chain, MAX_BRANCH_LEVELS } from './testing-depth';

const node = (text: string, ...children: MindMapNode[]): MindMapNode => ({
  id: text,
  text,
  children,
});

const mindMap = (root: MindMapNode): MindMap => ({ ...mindMapKind.create('A'), root });

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a mind map can hold. */
const everything: MindMap = {
  ...mindMap(
    node(
      'Root "v2"',
      { ...node('Red', node('inherits'), { ...node('own'), color: '#aabbcc' }), color: 'red' },
      node('none', node('two\nlines'), node(' ')),
      node('<<last>>'),
    ),
  ),
  name: 'Every [feature]',
  description: 'What the writer\nknows.',
};

/** What a text of the written diagram shows: the codes read back. */
const shown = (written: string) =>
  written.replace(/<U\+([0-9A-F]{4})>/g, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );
const oneLine = (value: string) => value.replace(/[\s\p{Cc}\p{Co}]+/gu, ' ').trim() || '\u00a0';
const all = ({ text, children }: MindMapNode, level = 1): [number, string][] => [
  [level, text],
  ...children.flatMap((child) => all(child, level + 1)),
];

describe('renderMindMapPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderMindMapPlantUml(parseMindMap(sample))).toMatchFileSnapshot(
      '__snapshots__/launch.puml',
    );
  });

  it('writes every part of a mind map as the golden file', async () => {
    await expect(renderMindMapPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes the tree in its order with one more sign per level, and the colors', () => {
    expect(renderMindMapPlantUml(everything)).toBe(
      [
        '@startmindmap',
        'title Every <U+005B>feature<U+005D>',
        "' description: What the writer knows.",
        '* Root <U+0022>v2<U+0022>',
        '**[#c76e67] Red',
        '***[#c76e67] inherits',
        '***[#aabbcc] own',
        '** none',
        '*** two lines',
        '*** <U+00A0>',
        '** <U+003C><U+003C>last<U+003E><U+003E>',
        '@endmindmap',
        '',
      ].join('\n'),
    );
  });

  it('gives every node the color of the root that sets none of its own', () => {
    const written = renderMindMapPlantUml(mindMap({ ...node('R', node('a')), color: 'blue' }));
    expect(body(written)).toEqual(['*[#6187c5] R', '**[#6187c5] a']);
  });

  it('writes a root without branches', () => {
    expect(body(renderMindMapPlantUml(mindMap(node('R'))))).toEqual(['* R']);
  });

  it('writes the deepest tree a file can hold', () => {
    const lines = body(renderMindMapPlantUml(chain(MAX_BRANCH_LEVELS)));
    expect(lines.at(-1)).toMatch(new RegExp(`^\\*{${MAX_BRANCH_LEVELS + 1}} `));
  });

  it.each([
    [':a;', '<U+003A>a;'],
    ['_ no box', '<U+005F> no box'],
    ['* star', '<U+002A> star'],
    ['- left', '<U+002D> left'],
    ['[#red] x', '<U+005B><U+0023>red<U+005D> x'],
    ["/' open", '<U+002F><U+0027> open'],
    ['@endmindmap', '<U+0040>endmindmap'],
  ])('writes the text %j so that it is no syntax', (value, escaped) => {
    expect(body(renderMindMapPlantUml(mindMap(node(value))))).toEqual([`* ${escaped}`]);
  });

  it('keeps every text in its place', () => {
    const awkward = fc.record({
      model: mindMaps,
      name: nonEmpty,
      description: nonEmpty,
    });
    fc.assert(
      fc.property(awkward, ({ model, name, description }) => {
        const written = renderMindMapPlantUml({ ...model, name, description });
        const [start, title, comment, ...rest] = written.split('\n');
        expect(start).toBe('@startmindmap');
        expect(title).toMatch(/^title [^\n\r"'[\]{}]*(<U\+[0-9A-F]{4}>[^\n\r"'[\]{}]*)*$/);
        expect(comment).toMatch(/^' description:( [^\n\r]*)?$/);
        expect(comment).not.toMatch(/@start|\\$/i);
        expect(rest.splice(-2)).toEqual(['@endmindmap', '']);
        // The notes and frames are comments after the topics.
        const comments = rest.splice(rest.length - (model.annotations?.length ?? 0));
        expect(comments.filter((line) => !line.startsWith("' "))).toEqual([]);
        const lines = rest.map((line) => /^(\*+)(?:\[#[0-9a-fA-F]{6}\])? (.+)$/.exec(line)!);
        expect(lines.map(([, stars, label]) => [stars!.length, shown(label!)])).toEqual(
          all(model.root).map(([level, text]) => [level, oneLine(text)]),
        );
        for (const [, , label] of lines) {
          expect(label!.replace(/<U\+[0-9A-F]{4}>/g, '')).not.toMatch(/[<>[\]{}\n\r\\"']/);
        }
      }),
      RUNS,
    );
  });

  it('is the content of the PlantUML exporter', async () => {
    const exporter = mindMapKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(everything, { baseName: 'launch' })).toEqual([
      {
        name: 'launch.puml',
        mediaType: 'text/x-plantuml',
        content: renderMindMapPlantUml(everything),
      },
    ]);
  });
});
