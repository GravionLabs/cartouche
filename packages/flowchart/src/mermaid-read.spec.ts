// @vitest-environment jsdom
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { flowchartMermaidImporter, readFlowchartMermaid } from './mermaid-read';
import { parseFlowchart } from './parse';
import { serializeFlowchart } from './serialize';
import { read } from './testing-mermaid';

const flow = (...lines: string[]) => ['flowchart TD', ...lines, ''].join('\n');
const model = (...lines: string[]) => readFlowchartMermaid(flow(...lines)).model;
const notes = (...lines: string[]) => readFlowchartMermaid(flow(...lines)).notes;

/** Each line as `from to`, with what is not the default. */
const lines = (...source: string[]) =>
  model(...source).lines.map(({ from, to, style, arrow, text }) =>
    [from, to, style, arrow, text && `"${text}"`].filter(Boolean).join(' '),
  );
const parents = (...source: string[]) =>
  Object.fromEntries(model(...source).nodes.map(({ id, parent }) => [id, parent]));

/** Where and why the reader refuses the text. */
function problem(source: string): { message: string; line?: number; column?: number } {
  try {
    readFlowchartMermaid(source);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    return { message: error.message, line: error.range?.line, column: error.range?.column };
  }
  throw new Error('The text was read');
}

const NEAREST = 'Shapes that Cartouche does not have become the nearest one.';

describe('readFlowchartMermaid', () => {
  it.each([
    ['a[x]', undefined, 'squareRect'],
    ['a[|borders:lt|x]', undefined, 'rect'],
    ['a{x}', 'decision', 'diamond'],
    ['a([x])', 'terminator', 'stadium'],
    ['a[/x/]', 'input-output', 'lean_right'],
    ['a[(x)]', 'database', 'cylinder'],
    ['a[[x]]', 'subprocess', 'subroutine'],
    ['a((x))', 'circle', 'circle'],
    ['a@{ shape: diam, label: "x" }', 'decision', 'diam'],
    ['a[x]@{ shape: cyl }', 'database', 'cyl'],
    ['a@{\n  shape: lean-r\n  label: "x"\n}', 'input-output', 'lean-r'],
  ])('reads %j as Mermaid does, without a notice', async (written, shape, theirs) => {
    const { model, notes } = readFlowchartMermaid(flow(written));
    expect(model.nodes).toEqual([{ id: 'a', type: 'node', text: 'x', ...(shape && { shape }) }]);
    expect(notes).toEqual([]);
    expect((await read(flow(written))).nodes.get('a')).toMatchObject({ label: 'x', shape: theirs });
  });

  it.each([
    ['a(x)', undefined, 'roundedRect'],
    ['a>x]', undefined, 'odd'],
    ['a{{x}}', 'decision', 'hexagon'],
    ['a(-x-)', 'terminator', 'ellipse'],
    ['a(((x)))', 'circle', 'doublecircle'],
    ['a[/x\\]', 'input-output', 'trapezoid'],
    ['a[\\x/]', 'input-output', 'inv_trapezoid'],
    ['a[\\x\\]', 'input-output', 'lean_left'],
    ['a[x]@{ shape: docs }', 'input-output', 'docs'],
    ['a[x]@{ shape: cloud }', undefined, 'cloud'],
  ])('reads %j as the nearest shape and says so', async (written, shape, theirs) => {
    const { model, notes } = readFlowchartMermaid(flow(written));
    expect(model.nodes).toEqual([{ id: 'a', type: 'node', text: 'x', ...(shape && { shape }) }]);
    expect(notes).toEqual([NEAREST]);
    expect((await read(flow(written))).nodes.get('a')).toMatchObject({ label: 'x', shape: theirs });
  });

  it.each([
    ['a["one (two) [three]"]', 'one (two) [three]'],
    ['a["#quot;q#quot; #35;1"]', '"q" #1'],
    ['a["`**bold** and _it_`"]', 'bold and it'],
    ['a["**stars** stay"]', '**stars** stay'],
    ['a[one<br/>two]', 'one\ntwo'],
    ['a["one\\ntwo"]', 'one\ntwo'],
    ['a[one\n    two]', 'one\ntwo'],
    ['a["one\n%% a comment\ntwo"]', 'one\ntwo'],
    ['a["<b class="x">b</b>"]', "<b class='x'>b</b>"],
    ['a[fa:fa-car By car]', 'By car'],
    ['a[fa:fa-car]', 'a'],
    ['a@{ icon: "fa:car" }', 'a'],
    ['a[" "]', '\u00a0'],
    ['a@{ label: 12 }', '12'],
    ['a', 'a'],
  ])('reads the text of %j', (written, text) => {
    expect(model(written).nodes.map((node) => node.text)).toEqual([text]);
  });

  it('keeps the shape and text of a node that is mentioned again', () => {
    expect(model('a{x} --> b', 'a --> c', 'b[later]').nodes).toEqual([
      { id: 'a', type: 'node', shape: 'decision', text: 'x' },
      { id: 'b', type: 'node', text: 'later' },
      { id: 'c', type: 'node', text: 'c' },
    ]);
  });

  it.each([
    ['a --> b', 'a b'],
    ['a --- b', 'a b none'],
    ['a <--> b', 'a b both'],
    ['a -.-> b', 'a b dotted'],
    ['a -.- b', 'a b dotted none'],
    ['a <-.-> b', 'a b dotted both'],
    ['a ==> b', 'a b thick'],
    ['a === b', 'a b thick none'],
    ['a <==> b', 'a b thick both'],
    ['a-->b', 'a b'],
    ['a\n  --> b', 'a b'],
    ['a -->|yes| b', 'a b "yes"'],
    ['a -->|"yes (1)"| b', 'a b "yes (1)"'],
    ['a -- yes, sir --> b', 'a b "yes, sir"'],
    ['a -- "yes" --- b', 'a b none "yes"'],
    ['a <-- yes --> b', 'a b both "yes"'],
    ['a -. v1.2 .-> b', 'a b dotted "v1.2"'],
    ['a == a=b ==> b', 'a b thick "a=b"'],
    ['a e1@--> b', 'a b'],
  ])('reads the line %j', (written, expected) => {
    expect(lines(written)).toEqual([expected]);
    expect(notes(written)).toEqual([]);
  });

  it('reads chains and nodes joined with &', () => {
    expect(lines('a & b --> c -.-> d & e; f==>a')).toEqual([
      'a c',
      'b c',
      'c d dotted',
      'c e dotted',
      'f a thick',
    ]);
  });

  it('gives each line an id, its own name when it has one', () => {
    expect(
      model('a e1@--> b', 'a --> b', 'a --> b', 'e1@{ animate: true }').lines.map(({ id }) => id),
    ).toEqual(['e1', 'a-b', 'a-b-2']);
    expect(model('a e1@--> b', 'e1@{ animate: true }').nodes).toHaveLength(2);
  });

  it('finds the names of lines in text without white space', () => {
    expect(model('a-->b-->c e1@-->d;e-->f e2@-->g').lines.map(({ id }) => id)).toEqual([
      'a-b',
      'b-c',
      'e1',
      'e-f',
      'e2',
    ]);
    expect(model('a-->b-->c@{ shape: diam }').nodes.at(-1)).toMatchObject({ shape: 'decision' });
  });

  it('reads subgraphs in subgraphs with their titles', () => {
    expect(
      model(
        'subgraph one [The first]',
        '  a --> b',
        '  subgraph two',
        '    c',
        '  end',
        'end',
        'subgraph A longer title',
        'end',
      ).nodes,
    ).toEqual([
      { id: 'one', type: 'group', text: 'The first' },
      { id: 'a', type: 'node', text: 'a', parent: 'one' },
      { id: 'b', type: 'node', text: 'b', parent: 'one' },
      { id: 'two', type: 'group', text: 'two', parent: 'one' },
      { id: 'c', type: 'node', text: 'c', parent: 'two' },
      { id: 'subGraph2', type: 'group', text: 'A longer title' },
    ]);
  });

  it.each([
    [
      'a node in two subgraphs lies in the first',
      ['subgraph s', 'a', 'end', 'subgraph t', 'a --> b', 'end'],
      { s: undefined, a: 's', t: undefined, b: 't' },
    ],
    [
      'a subgraph of the same name adds to the first',
      ['subgraph s', 'a', 'end', 'subgraph s', 'b', 'end'],
      { s: undefined, a: 's', b: 's' },
    ],
    [
      'a subgraph that is mentioned in another lies in it',
      ['subgraph s', 'a', 'end', 'subgraph t', 's --> b', 'end'],
      { s: 't', a: 's', t: undefined, b: 't' },
    ],
    [
      'subgraphs that mention each other make no circle',
      ['subgraph s', 't', 'end', 'subgraph t', 's', 'end'],
      { s: 't', t: undefined },
    ],
    [
      'a subgraph that mentions itself does not lie in itself',
      ['subgraph s', 's --> a', 'end'],
      { s: undefined, a: 's' },
    ],
  ])('%s, as in Mermaid', async (_, source, expected) => {
    expect(parents(...source)).toEqual(expected);
    const theirs = (await read(flow(...source))).nodes;
    expect(Object.fromEntries([...theirs].map(([id, { parent }]) => [id, parent]))).toEqual(
      expected,
    );
  });

  it('keeps a line of a subgraph, but not one to something inside it', () => {
    const source = ['subgraph s', 'subgraph t', 'a', 'end', 'end', 'b --> s', 's --> a', 't --> s'];
    expect(lines(...source)).toEqual(['b s']);
    expect(notes(...source)).toEqual([
      'Lines between a subgraph and something inside it are left out.',
    ]);
  });

  it.each([
    ['flowchart LR\n', 'left-right'],
    ['graph BT;a', 'bottom-top'],
    ['flowchart RL', 'right-left'],
    ['graph >\na', 'left-right'],
    ['flowchart TD\n', undefined],
    ['flowchart\n', undefined],
  ])('reads the direction of %j', (source, direction) => {
    expect(readFlowchartMermaid(source).model.direction).toBe(direction);
  });

  it.each([
    ['flowchart TD\naccTitle: Order #35;1\naccDescr: What happens.\na\n', 'Order #1'],
    ['---\ntitle: Plan\n---\ngraph TD\naccDescr {\n  What\n  happens.\n}\na\n', 'Plan'],
    ['graph TD\naccDescr: What happens.\na\n', 'file'],
  ])('reads name and description of %j', (source, name) => {
    const { model } = readFlowchartMermaid(source, { name: 'file' });
    expect(model.name).toBe(name);
    expect(model.description?.replace('\n', ' ')).toBe('What happens.');
  });

  it('leaves out what has no place, and names each once', () => {
    const { model, notes } = readFlowchartMermaid(
      [
        '%%{init: {"theme": "dark"}}%%',
        'flowchart TD',
        'a(fa:fa-car x):::c ----> b(y):::c',
        'b --x c["`**z**`"]',
        'c o--o a',
        'a ~~~ c',
        'style a fill:#f9f,stroke:#333;',
        'linkStyle 0 stroke:red',
        'classDef c fill:#fff;',
        'class a,b c',
        'click a "https://example.com/?a;b" "tip"',
        'click b call back()',
        'subgraph s',
        '  direction LR',
        '  a --> s',
        'end',
        's@{ view: collapsed }',
      ].join('\n'),
    );
    expect(model.nodes.map(({ id, text }) => [id, text])).toEqual([
      ['a', 'x'],
      ['b', 'y'],
      ['c', 'z'],
      ['s', 's'],
    ]);
    expect(model.lines.map(({ from, to, arrow }) => [from, to, arrow])).toEqual([
      ['a', 'b', undefined],
      ['b', 'c', undefined],
      ['c', 'a', 'both'],
    ]);
    expect(notes).toEqual([
      NEAREST,
      'Icons and images are left out.',
      'Markdown formatting in texts is left out.',
      'Styles are left out.',
      'Classes are left out.',
      'Links and callbacks are left out.',
      'Directions other than that of the flowchart are left out.',
      'Lengths of lines are left out.',
      'Crosses and circles at the ends of lines become arrows.',
      'Invisible lines are left out.',
      'Lines between a subgraph and something inside it are left out.',
      'Directives and settings of Mermaid are left out.',
    ]);
    expect(parseFlowchart(serializeFlowchart(model))).toStrictEqual(model);
  });

  it.each([
    ['', 'A "flowchart" or "graph" is expected here', 1, 1],
    ['%% c\nmindmap\n', 'A "flowchart" or "graph" is expected here', 2, 1],
    ['flowchart XY\n', 'A direction is TB, TD, BT, LR or RL', 1, 11],
    [flow('a -> b'), 'An arrow is written as "-->"', 2, 3],
    [flow('a b'), 'Unexpected text', 2, 3],
    [flow('a --> b %% c'), 'A comment stands on a line of its own', 2, 9],
    [flow('a -->'), 'The name of a node is expected here', 3, 1],
    [flow('a --> end'), '"end" closes a subgraph and is no name of a node', 2, 7],
    [flow('a -- yes'), 'The end of the line is missing', 2, 3],
    [flow('a -- yes -- b'), 'The end of the line is expected here', 2, 10],
    [flow('a -->|yes b'), 'The closing "|" is missing', 2, 6],
    [flow('%% c', '', 'a[open'), 'The node is not closed', 4, 2],
    [flow('a[x (y)]'), 'Quotes are missing around a text', 2, 5],
    [flow('a["x]'), 'The closing quote is missing', 2, 3],
    [flow('a["`x"]'), 'The closing `" is expected', 2, 6],
    [flow('a[]'), 'A text is expected here', 2, 3],
    [flow('a@{ shape: rect'), 'The "}" is missing', 2, 2],
    [flow('a@{ shape: [ }'), 'is no list of "name: value"', 2, 2],
    [flow('subgraph s', 'a'), 'The "end" of the subgraph is missing', 2, 1],
    [flow('a', 'end'), 'There is no subgraph for this "end" to close', 3, 1],
    [flow('style a'), 'This is no statement with "style"', 2, 1],
    [flow('accDescr {', 'x'), 'The "}" of "accDescr" is missing', 2, 1],
    ['---\ntitle: x\n', 'The closing "---" is missing', 1, 1],
  ])('refuses %j with its place', (source, message, line, column) => {
    const found = problem(source);
    expect(found.message).toContain(message);
    expect(found).toMatchObject({ line, column });
  });

  it('refuses more lines and deeper subgraphs than it can show', () => {
    const many = Array.from({ length: 101 }, (_, i) => `n${i}`).join(' & ');
    expect(problem(flow(`${many} --> ${many}`)).message).toBe(
      'The flowchart has more than 10000 lines',
    );
    const nested = (depth: number) =>
      flow(
        ...Array.from({ length: depth }, (_, i) => `subgraph s${i}`),
        ...Array<string>(depth).fill('end'),
      );
    expect(readFlowchartMermaid(nested(100)).model.nodes).toHaveLength(100);
    expect(problem(nested(101))).toMatchObject({
      message: 'Subgraphs are nested more than 100 levels deep',
      line: 102,
    });
    // Without a subgraph in another in the text: each mentions the one before it.
    const chained = Array.from({ length: 200 }, (_, i) => `subgraph s${i}\ns${i - 1}\nend`);
    expect(problem(flow(...chained)).message).toBe(
      'Subgraphs are nested more than 100 levels deep',
    );
  });
});

describe('flowchartMermaidImporter', () => {
  it('names the flowchart after the file', async () => {
    const { model } = await flowchartMermaidImporter.import([
      { name: 'order.mmd', content: 'graph LR\n  a --> b\n' },
    ]);
    expect(model.name).toBe('order');
  });

  it('accepts a flowchart or graph and no other diagram', () => {
    const accepts = (content: string) =>
      flowchartMermaidImporter.accepts!([{ name: 'a.mmd', content }]);
    expect(['flowchart TD\n', '%% c\ngraph LR;a', 'flowchart-elk TD\n'].map(accepts)).toEqual([
      true,
      true,
      true,
    ]);
    expect(['mindmap\n', 'classDiagram\n', ''].map(accepts)).toEqual([false, false, false]);
  });
});
