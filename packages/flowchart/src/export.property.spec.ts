// @vitest-environment jsdom
import {
  renderFlowchartMarkdown,
  renderFlowchartMermaid,
  renderFlowchartPlantUml,
} from '@gravionlabs/cartouche-flowchart';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { groupNesting, joinsOwnGroup } from './nesting';
import { flowcharts } from './testing-diagrams';
import { read } from './testing-mermaid';

// Fewer than elsewhere: each example is parsed by Mermaid.
const runs = { numRuns: 100 };

describe('the exporters with any names and texts', () => {
  it('writes Mermaid that keeps every node and every line it can show', async () => {
    await fc.assert(
      fc.asyncProperty(flowcharts, async (model) => {
        const { nodes, edges } = await read(renderFlowchartMermaid(model));
        const ids = new Set(model.nodes.map(({ id }) => id));
        const nesting = groupNesting(model.nodes);
        const shown = model.lines.filter(
          (line) =>
            ids.has(line.from) &&
            ids.has(line.to) &&
            !joinsOwnGroup(nesting, line) &&
            !(line.from === line.to && nesting.childrenOf.has(line.from)),
        );
        expect(nodes.size).toBe(model.nodes.length);
        expect(edges).toHaveLength(shown.length);
      }),
      runs,
    );
  });

  it('writes PlantUML with no name or text read as syntax', () => {
    fc.assert(
      fc.property(flowcharts, (model) => {
        const written = renderFlowchartPlantUml(model).split('\n');
        expect(written.at(-2)).toBe('@enduml');
        const statements = written.slice(2, -2).filter((line) => !line.trim().startsWith("'"));
        for (const line of statements) {
          // Codes, the arrows and the blocks aside, nothing of markup is left.
          expect(line).toMatch(
            /^(?:(?:top to bottom|left to right) direction| *\}| *\w+ "[^"\n\r\\[\]{}]*" as n\d+(?: \{)?|n\d+ <?-(?:\[(?:dotted|bold)\])?->? n\d+(?: : [^"\n\r\\[\]{}]*)?)$/,
          );
        }
        expect(statements.filter((line) => line.includes('" as n'))).toHaveLength(
          model.nodes.length,
        );
      }),
      runs,
    );
  });

  it('writes Markdown with one row for each node and line', () => {
    fc.assert(
      fc.property(flowcharts, (model) => {
        const written = renderFlowchartMarkdown(model, 'a');
        const rows = written
          .split('\n## Nodes\n')[1]!
          .split('\n')
          .filter((l) => l.startsWith('|'));
        const expected = [model.nodes.length, model.lines.length]
          .map((n) => (n === 0 ? 0 : n + 2))
          .reduce((a, b) => a + b);
        expect(rows).toHaveLength(expected);
        // As many cells as columns: no `|` of a text is left as it is.
        for (const row of rows) expect([3, 5]).toContain(row.split(/(?<!\\)\|/).length - 2);
      }),
      runs,
    );
  });
});
