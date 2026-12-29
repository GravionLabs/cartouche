// @vitest-environment jsdom
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { renderFlowchartMermaid } from './mermaid';
import { readFlowchartMermaid } from './mermaid-read';
import type { Flowchart } from './model';
import { groupNesting, joinsOwnGroup } from './nesting';
import { parseFlowchart } from './parse';
import { linesIntoOwnGroup } from './rules';
import { serializeFlowchart } from './serialize';
import { RUNS } from './testing-arbitraries';
import { flowcharts } from './testing-diagrams';
import { read } from './testing-mermaid';

const flat = (value: string) => value.replace(/\s+/g, ' ').trim();
const byId = <T extends { id: string }>(list: T[]) =>
  list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** What Mermaid text can say of a flowchart, with the names that the writer gives the nodes. */
function sayable(flowchart: Flowchart) {
  const { nodes, lines } = flowchart;
  const aliases = new Map(nodes.map(({ id }, i) => [id, `n${i}`]));
  const nesting = groupNesting(nodes);
  return {
    name: flat(flowchart.name) || 'fallback',
    direction: flowchart.direction ?? 'top-bottom',
    nodes: byId(
      nodes.map(({ id, type, shape, text }) => ({
        id: aliases.get(id)!,
        type,
        shape,
        text: flat(text),
        parent: aliases.get(nesting.parentOf.get(id) ?? ''),
      })),
    ),
    lines: lines
      .filter(
        (line) =>
          aliases.has(line.from) &&
          aliases.has(line.to) &&
          !joinsOwnGroup(nesting, line) &&
          !(line.from === line.to && nesting.childrenOf.has(line.from)),
      )
      .map(({ from, to, text, style, arrow }) => ({
        from: aliases.get(from),
        to: aliases.get(to),
        text: flat(text ?? ''),
        style,
        arrow,
      })),
  };
}

/** The same of a flowchart that was read, whose nodes have these names as ids. */
const said = ({ name, direction = 'top-bottom', nodes, lines }: Flowchart) => ({
  name: flat(name),
  direction,
  nodes: byId(
    nodes.map(({ id, type, shape, text, parent }) => ({
      id,
      type,
      shape,
      text: flat(text),
      parent,
    })),
  ),
  lines: lines.map(({ from, to, text, style, arrow }) => ({
    from,
    to,
    text: flat(text ?? ''),
    style,
    arrow,
  })),
});

describe('reading what the writer wrote', () => {
  it('gives the same flowchart apart from ids and positions', () => {
    fc.assert(
      fc.property(flowcharts, (flowchart) => {
        const { model } = readFlowchartMermaid(renderFlowchartMermaid(flowchart), {
          name: 'fallback',
        });
        const expected = sayable(flowchart);
        expect(said(model)).toEqual(expected);
        // With something that is not shown, the summary in the text is not that of what is read.
        const nesting = groupNesting(flowchart.nodes);
        const whole =
          expected.lines.length === flowchart.lines.length &&
          flowchart.nodes.every(({ id, parent }) => nesting.parentOf.get(id) === parent);
        const kept = whole ? (model.description ?? '') : flat(flowchart.description ?? '');
        expect(kept).toBe(flat(flowchart.description ?? ''));
      }),
      RUNS,
    );
  });
});

const id = fc.constantFrom('A', 'B', 'x', 'o', 'a-b', 'a.b', '2', 'é', 'S', 'T', 'k:1');
const label = fc.constantFrom('one', 'two words', '"q (x) [y]"', 'a-b', 'x', '"`md`"');
const node = fc
  .tuple(
    id,
    fc.constantFrom(
      ['', ''],
      ['[', ']'],
      ['(', ')'],
      ['{', '}'],
      ['((', '))'],
      ['([', '])'],
      ['[(', ')]'],
      ['[/', '/]'],
      ['>', ']'],
    ),
    label,
    fc.constantFrom('', '', ':::c'),
  )
  .map(([key, [open, close], text, style]) => `${key}${open && open + text + close}${style}`);
const group = fc.array(node, { minLength: 1, maxLength: 2 }).map((all) => all.join(' & '));
const line = fc.oneof(
  fc.constantFrom('-->', '---', '<-->', '--x', 'o--o', 'x-->', '---->', '==>', '-.->', '-..-'),
  fc.constantFrom('~~~', '<---', '==x', 'e1@-->'),
  label.map((text) => `-->|${text}|`),
  fc
    .tuple(fc.constantFrom('--', '<--', 'x--'), label, fc.constantFrom('-->', '---', '--x'))
    .map((parts) => parts.join(' ')),
  label.map((text) => `== ${text} ==>`),
  label.map((text) => `<-. ${text} .->`),
);
const chain = fc
  .tuple(group, fc.array(fc.tuple(line, fc.constantFrom(' ', '', '\n'), group), { maxLength: 2 }))
  .map(([first, rest]) => first + rest.map((parts) => ` ${parts.join('')}`).join(''));
const { statement } = fc.letrec<{ statement: string; subgraph: string }>((tie) => ({
  statement: fc.oneof(
    { depthSize: 'small' },
    { weight: 4, arbitrary: chain },
    { weight: 1, arbitrary: fc.constantFrom('style A fill:#fff', '%% c [', 'direction LR') },
    { weight: 2, arbitrary: tie('subgraph') },
  ),
  subgraph: fc
    .tuple(
      fc.constantFrom('S', 'T', 'S[Title x]', 'T ["q (r)"]', 'two words', '"one"', 'A'),
      fc.array(tie('statement'), { maxLength: 3 }),
    )
    .map(([head, body]) => ['subgraph ' + head, ...body, 'end'].join('\n')),
}));
const source = fc
  .tuple(fc.constantFrom('flowchart TD', 'graph RL'), fc.array(statement, { maxLength: 4 }))
  .map((parts) => `${parts.flat().join('\n')}\n`);

describe('the reader and the package mermaid', () => {
  it('read the same nodes, subgraphs and lines from a text', async () => {
    let compared = 0;
    await fc.assert(
      fc.asyncProperty(source, async (text) => {
        // The reader takes some texts that Mermaid refuses.
        const theirs = await read(text).catch(() => undefined);
        if (!theirs) return;
        compared += 1;
        const { model } = readFlowchartMermaid(text);
        expect(model.direction).toBe(theirs.direction === 'RL' ? 'right-left' : undefined);
        expect(
          byId(model.nodes.map(({ id, text, type, parent }) => ({ id, text, type, parent }))),
        ).toEqual(
          byId(
            [...theirs.nodes].map(([id, { label, group, parent }]) => ({
              id,
              text: label,
              type: group ? 'group' : 'node',
              parent,
            })),
          ),
        );
        const edges = theirs.edges
          .filter(({ thickness }) => thickness !== 'invisible')
          .map((edge, i) => ({ id: `${i}`, ...edge }));
        const left = new Set(linesIntoOwnGroup(model.nodes, edges as never[]).map(({ id }) => id));
        expect(
          model.lines.map(({ from, to, text = '', style = 'normal', arrow }) => ({
            from,
            to,
            text,
            style,
            start: arrow === 'both',
            end: arrow !== 'none',
          })),
        ).toEqual(
          edges
            .filter((edge) => !left.has(edge.id))
            .map(({ from, to, label, thickness, start, end }) => ({
              from,
              to,
              text: label,
              // Mermaid's word for two ends that do not fit together.
              style: thickness === 'INVALID' ? 'normal' : thickness,
              start: start !== 'none',
              end: end !== 'none',
            })),
        );
      }),
      { numRuns: 200 },
    );
    expect(compared).toBeGreaterThan(50);
  });
});

/** The flowchart, or why the text is refused; any other error is thrown. */
function outcome(text: string): Flowchart | DiagramFormatError {
  try {
    return readFlowchartMermaid(text).model;
  } catch (error) {
    if (error instanceof DiagramFormatError) return error;
    throw error;
  }
}

describe('the reader with any text', () => {
  it('gives a flowchart that can be saved, or a format error with a place', () => {
    const part = fc.constantFrom(
      'flowchart',
      'graph',
      'TD',
      'subgraph',
      'end',
      'style',
      'click',
      'class',
      'direction',
      '\n',
      ' ',
      ';',
      'a',
      'x',
      'o',
      '1',
      'é',
      '.',
      ',',
      ':',
      ':::',
      '&',
      ' & ',
      '@',
      '@{',
      '}',
      '[',
      ']',
      '(',
      ')',
      '((',
      '))',
      '{',
      '[/',
      '/]',
      '\\]',
      '>',
      '|',
      '"',
      '`',
      '"`',
      '`"',
      '--',
      '-->',
      '-.',
      '.->',
      '==',
      '==>',
      '~~~',
      '<',
      '-',
      '=',
      '%%',
      '%%{',
      '}%%',
      '---',
      'accTitle:',
      'accDescr {',
      'shape: rect',
      'label: "x"',
      '#35;',
      '<br/>',
      'fa:fa-car',
    );
    const syntax = fc.array(part, { maxLength: 30 }).map((parts) => parts.join(''));
    fc.assert(
      fc.property(
        fc.oneof(
          syntax,
          syntax.map((rest) => `flowchart TD\n${rest}`),
          source,
        ),
        (text) => {
          const found = outcome(text);
          if (found instanceof DiagramFormatError) return found.range !== undefined;
          expect(parseFlowchart(serializeFlowchart(found))).toStrictEqual(found);
          return true;
        },
      ),
      { numRuns: 1000 },
    );
  });
});
