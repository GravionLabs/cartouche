// @vitest-environment jsdom
// Notes and frames are comments in the Mermaid and PlantUML text.

import {
  parseC4Diagram,
  renderC4DiagramMermaid,
  renderC4DiagramPlantUml,
} from '@gravionlabs/cartouche-c4';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';

/** What could end a note, a line or a comment too early. */
const AWKWARD = 'say "hi"\nend note %% {x}: a; b direction tb %%{init}%% \\';

const head = `kind: c4-diagram
version: 1
name: Shop
elements:
  - { id: a, type: system, name: A }
  - { id: b, type: system, name: B }
relations:
  - { id: l, from: a, to: b }
`;
const source = `${head}annotations:
  - { id: n1, type: note, text: ${JSON.stringify(AWKWARD)}, to: a }
  - { id: n2, type: note, text: About the line, to: l }
  - { id: f1, type: frame, name: ${JSON.stringify(AWKWARD)}, around: [a, b] }
`;

const renderMermaid = (text: string) => renderC4DiagramMermaid(parseC4Diagram(text));
const renderPU = (text: string) => renderC4DiagramPlantUml(parseC4Diagram(text));

/** The lines that the annotations add; every line of the text without them stays. */
function added(without: string, withThem: string): string[] {
  const rest = without.split('\n');
  const own = withThem.split('\n').filter((line) => {
    if (line !== rest[0]) return true;
    rest.shift();
    return false;
  });
  expect(rest).toEqual([]);
  return own.map((line) => line.trim());
}

describe('notes and frames in Mermaid and PlantUML text', () => {
  it('are comments, which the Mermaid parser accepts', async () => {
    const lines = added(renderMermaid(head), renderMermaid(source));

    expect(lines).toHaveLength(3);
    expect(lines.filter((line) => !line.startsWith('%% '))).toEqual([]);
    await expect(mermaid.parse(renderMermaid(source))).resolves.toBeTruthy();
  });

  it('are comments in PlantUML', () => {
    const lines = added(renderPU(head), renderPU(source));

    expect(lines).toHaveLength(3);
    expect(lines.filter((line) => !line.startsWith("' "))).toEqual([]);
    expect(added(renderPU(head), renderPU(source))[1]).toBe(
      "' note on line from A to B: About the line",
    );
  });
});
