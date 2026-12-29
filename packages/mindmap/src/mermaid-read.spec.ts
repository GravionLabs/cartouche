// @vitest-environment jsdom
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { renderMindMapMermaid } from './mermaid';
import { mindMapMermaidImporter, readMindMapMermaid } from './mermaid-read';
import type { MindMapNode } from './model';
import { parseMindMap } from './parse';
import { serializeMindMap } from './serialize';
import { RUNS } from './testing-arbitraries';
import { chain, MAX_BRANCH_LEVELS } from './testing-depth';
import { mindMaps } from './testing-diagrams';
import { read, type ReadNode } from './testing-mermaid';

/** The labels as a tree of lists: a label, then its branches. */
type Tree = [string, ...Tree[]];
const tree = ({ text, children }: MindMapNode): Tree => [text, ...children.map(tree)];
const theirs = ({ label, children }: ReadNode): Tree => [label.trim(), ...children.map(theirs)];

const mine = (source: string): Tree => tree(readMindMapMermaid(source).model.root);

/** Where and why the reader refuses the text. */
function problem(source: string): { message: string; line?: number; column?: number } {
  try {
    readMindMapMermaid(source);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    return { message: error.message, line: error.range?.line, column: error.range?.column };
  }
  throw new Error('The text was read');
}

describe('readMindMapMermaid', () => {
  it.each([
    ['an even indentation', 'mindmap\n  R\n    A\n      B\n    C\n', ['R', ['A', ['B']], ['C']]],
    [
      'an uneven indentation',
      'mindmap\n R\n        A\n    B\n      C\n   D\n',
      ['R', ['A'], ['B', ['C']], ['D']],
    ],
    ['tabs', 'mindmap\n\tR\n\t\t\tA\n\t\tB\n', ['R', ['A'], ['B']]],
    ['a comment after the keyword', 'mindmap %% c\n  R\n    A\n', ['R', ['A']]],
    ['empty and comment lines', 'mindmap\n\n%% c\n  R\n\n      %% c\n    A\n\n', ['R', ['A']]],
    ['CRLF', 'mindmap\r\n  R\r\n    A\r\n', ['R', ['A']]],
  ] as const)('reads %s as Mermaid does', async (_, source, expected) => {
    expect(mine(source)).toEqual(expected);
    expect(theirs(await read(source))).toEqual(expected);
  });

  it.each([
    'id[Square]',
    'id(Rounded)',
    'id((Circle))',
    'id))Bang((',
    'id)Cloud(',
    'id{{Hexagon}}',
    '((No id))',
    '-)Exploding(-',
    'id["quoted [a] (b) {c}"]',
    'id[a {b]',
    'id[two\n      lines]',
    'id["two\n%% not a part\n      lines"]',
    'Plain text: with #35; and ]',
    'A node with spaces   ',
  ])('reads the node %j as its text, as Mermaid does', async (written) => {
    const source = `mindmap\n  R\n    ${written}\n`;
    const [text] = readMindMapMermaid(source).model.root.children.map((c) => c.text);
    const [other] = (await read(source)).children.map((c) => c.label);
    const flat = (value: string) => value.replace(/#35;/g, '#').replace(/\s+/g, ' ').trim();
    expect(flat(text!)).toBe(flat(other!));
  });

  it.each([
    ['On effectiveness<br/>and features', 'On effectiveness\nand features'],
    ['one <BR> two<br />three', 'one\ntwo\nthree'],
    ['<br>', '\u00a0'],
  ])('breaks the lines of the node %j without a shape', (written, expected) => {
    const { model, notes } = readMindMapMermaid(`mindmap\n  R\n    ${written}\n`);
    expect(tree(model.root)).toEqual(['R', [expected]]);
    expect(notes).toEqual([]);
    expect(parseMindMap(serializeMindMap(model))).toStrictEqual(model);
  });

  it('reads the shapes as their text and names them once', () => {
    const { model, notes } = readMindMapMermaid('mindmap\n  r((R))\n    a[A]\n    b{{B}}\n');
    expect(tree(model.root)).toEqual(['R', ['A'], ['B']]);
    expect(notes).toEqual(['Shapes of nodes are left out; their text is kept.']);
  });

  it('leaves out icons, classes, Markdown and settings, and names each once', () => {
    const { model, notes } = readMindMapMermaid(
      [
        '---',
        'title: Plan',
        'config:',
        '  theme: dark',
        '---',
        '%%{init: {}}%%',
        'mindmap',
        '  R',
        '  ::icon(fa fa-book)',
        '  :::urgent large',
        '    a["`**bold** and *italic*, snake_case, 2 * 3`"]',
        '    ::icon(mdi',
        '      mdi-x)',
        '    :::other',
        '    b["`__also__`"]',
      ].join('\n'),
    );
    expect(model.name).toBe('Plan');
    expect(tree(model.root)).toEqual(['R', ['bold and italic, snake_case, 2 * 3'], ['also']]);
    expect(notes).toEqual([
      'Shapes of nodes are left out; their text is kept.',
      'Icons are left out.',
      'Classes are left out.',
      'Markdown formatting in texts is left out.',
      'Directives and settings of Mermaid are left out.',
    ]);
  });

  it.each([
    ['Plain **bold** text', 'Plain bold text'],
    ['a[box *ital*]', 'box ital'],
    ['b["quoted __strong__"]', 'quoted strong'],
    ['c["`**bold *both***`"]', 'bold both'],
    ['***all*** of _it_', 'all of it'],
    ['*one<br>two*', 'one\ntwo'],
    ['[*<br>*]', '\u00a0'],
  ])('leaves out the emphasis of the node %j and says so', (written, expected) => {
    const { model, notes } = readMindMapMermaid(`mindmap\n  R\n    ${written}\n`);
    expect(tree(model.root)).toEqual(['R', [expected]]);
    expect(notes).toContain('Markdown formatting in texts is left out.');
  });

  it.each([
    ['snake_case_name', 'snake_case_name'],
    ['2 * 3 * 4', '2 * 3 * 4'],
    ['a*.ts b*.js', 'a*.ts b*.js'],
    ['**open', '**open'],
    ['#42;a#42; #95;b#95;', '*a* _b_'],
    ['`*code*` \\*c\\*', '`*code*` \\*c\\*'],
    ['"`plain`"', '"`plain`"'],
  ])('keeps the text %j, which has no emphasis, without a notice', (written, expected) => {
    const { model, notes } = readMindMapMermaid(`mindmap\n  R\n    ${written}\n`);
    expect(tree(model.root)).toEqual(['R', [expected]]);
    expect(notes).toEqual([]);
  });

  it('names the mind map after the file, and keeps a text of only spaces as one node', async () => {
    const imported = await mindMapMermaidImporter.import([
      { name: 'ideas.mmd', content: 'mindmap\n  r["  "]\n' },
    ]);
    expect(imported.model.name).toBe('ideas');
    expect(imported.model.root.text).toBe('\u00a0');
    expect(parseMindMap(serializeMindMap(imported.model))).toStrictEqual(imported.model);
  });

  it('accepts a mindmap and no other diagram', () => {
    const accepts = (content: string) => mindMapMermaidImporter.accepts!([{ name: 'a', content }]);
    expect(accepts('%% c\nmindmap\n  R\n')).toBe(true);
    expect(accepts('classDiagram\n')).toBe(false);
  });

  it.each([
    ['', 'There is no "mindmap"', 1, 1],
    ['flowchart TD\n', 'A "mindmap" is expected here', 1, 1],
    ['mindmap\n', 'The mind map has no node', 2, 1],
    ['mindmap R\n', 'Unexpected text', 1, 9],
    ['mindmap\n  R\n  S\n', 'A mind map has one root', 3, 3],
    ['mindmap\n    R\n  S\n', 'A mind map has one root', 3, 3],
    ['mindmap\n  R\nS\n', 'A mind map has one root', 3, 1],
    ['mindmap\n  a[open\n    b\n', 'The node is not closed', 2, 4],
    ['mindmap\n  a["open]\n', 'The node is not closed', 2, 4],
    ['mindmap\n  a[]\n', 'The text of the node is missing', 2, 5],
    ['mindmap\n  a["x" ]\n', 'The end of the shape is expected', 2, 8],
    ['mindmap\n  a["`x"]\n', 'The closing `" is expected', 2, 8],
    ['mindmap\n  a[x] b\n', 'Unexpected text', 2, 8],
    ['mindmap\n  a {b}\n', 'Unexpected text', 2, 5],
    ['mindmap\n  {b}\n', 'A node is expected here', 2, 3],
    ['mindmap\n  R\n  ::icon(x\n', 'The ")" of the icon is missing', 3, 3],
  ])('refuses %j with its place', (source, message, line, column) => {
    const found = problem(source);
    expect(found.message).toContain(message);
    expect(found).toMatchObject({ line, column });
  });

  it('reads the deepest tree a file can hold and refuses a deeper one', () => {
    const deepest = renderMindMapMermaid(chain(MAX_BRANCH_LEVELS));
    const { model } = readMindMapMermaid(deepest);
    expect(parseMindMap(serializeMindMap(model))).toStrictEqual(model);
    expect(problem(renderMindMapMermaid(chain(MAX_BRANCH_LEVELS + 1)))).toMatchObject({
      message: `A mind map has at most ${MAX_BRANCH_LEVELS} levels of branches`,
      line: MAX_BRANCH_LEVELS + 3,
    });
  });

  it('reads what the writer wrote: the same tree with the same texts', () => {
    // The writer puts a text on one line.
    const written = ({ text, children }: MindMapNode): Tree => [
      text.trim().replace(/\s+/g, ' ') || '\u00a0',
      ...children.map(written),
    ];
    fc.assert(
      fc.property(mindMaps, (model) => {
        expect(mine(renderMindMapMermaid(model))).toEqual(written(model.root));
      }),
      RUNS,
    );
  });

  it('gives a model or a format error for any text', () => {
    const parts = fc.constantFrom(
      'mindmap',
      '\n',
      ' ',
      'a',
      '(',
      ')',
      '[',
      ']',
      '{',
      '}',
      '"',
      '`',
      '*',
      '_',
      '-',
      '%%',
      '%%{',
      '}%%',
      '::icon(',
      ':::',
      '---',
      '#35;',
      '<br/>',
    );
    const syntax = fc.array(parts, { maxLength: 30 }).map((found) => found.join(''));
    fc.assert(
      fc.property(
        fc.oneof(
          syntax,
          syntax.map((rest) => `mindmap\n${rest}`),
        ),
        (source) => {
          try {
            const { model } = readMindMapMermaid(source);
            expect(parseMindMap(serializeMindMap(model))).toStrictEqual(model);
          } catch (error) {
            if (!(error instanceof DiagramFormatError)) throw error;
          }
        },
      ),
      RUNS,
    );
  });
});
