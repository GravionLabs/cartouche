// @vitest-environment jsdom
// A choice from the file to what is exported of it.

import {
  diffStateDiagrams,
  layoutStateDiagram,
  parseStateDiagram,
  renderStateDiagramDiffSvg,
  renderStateDiagramMarkdown,
  renderStateDiagramMermaid,
  renderStateDiagramPlantUml,
  renderStateDiagramSvg,
  serializeStateDiagram,
  type State,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { describeStateDiagram } from './describe';
import sample from '../../../../testdata/state-diagram/choice.uml.yaml?raw';

const diagram = parseStateDiagram(sample);
const withoutChoice: StateDiagram = {
  ...diagram,
  states: diagram.states.filter(({ id }) => id !== 'check'),
  transitions: diagram.transitions.filter(({ id }) => id === 'begin'),
};
const changed = (fields: Partial<State>): StateDiagram => ({
  ...diagram,
  states: diagram.states.map((s) => (s.id === 'check' ? { ...s, ...fields } : s)),
});

describe('a choice', () => {
  it('is read without a name, found without a mistake and written as it was', () => {
    expect(diagram.states[2]).toStrictEqual({ id: 'check', type: 'choice' });
    expect(stateDiagramKind.validate(diagram)).toEqual([]);
    expect(serializeStateDiagram(diagram)).toBe(sample);
  });

  it('is a diamond, filled like a card, that lines end on at a corner', () => {
    const layout = layoutStateDiagram(diagram);
    const { x, y, width, height } = layout.elements.get('check')!;
    expect([width, height]).toEqual([32, 32]);
    const svg = renderStateDiagramSvg(diagram);
    expect(svg).toContain(
      `M${x + 16} ${y}L${x + 32} ${y + 16}L${x + 16} ${y + 32}L${x} ${y + 16}Z`,
    );
  });

  it('has its color on the border', () => {
    const svg = renderStateDiagramSvg(changed({ color: '#123456' }));
    expect(svg).toMatch(/<path d="M[^"]*Z" fill="#[0-9a-f]+" stroke="#123456"/i);
  });

  it('is counted in the text alternative and marked in the Markdown', () => {
    expect(describeStateDiagram(diagram)).toBe('3 states, 1 choice and 4 transitions.');
    const page = renderStateDiagramMarkdown(diagram, { baseName: 'a' });
    expect(page).toContain('| Waiting | (choice) | payment received |');
  });

  it('is a <<choice>> in Mermaid, which Mermaid reads', async () => {
    const text = renderStateDiagramMermaid(diagram);
    expect(text).toContain('\n  state s2 <<choice>>\n');
    expect(text).toContain('\n  s1 --> s2 : payment received\n');
    expect(text).toContain('\n  s2 --> s3 : [amount is complete]\n');
    expect(text).not.toContain('%%');
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('keeps its block and names its hidden text in Mermaid', () => {
    const text = renderStateDiagramMermaid({
      ...diagram,
      states: [
        { id: 'o', type: 'state', name: 'Outer' },
        { id: 'c', type: 'choice', name: 'Which', parent: 'o' },
      ],
      transitions: [],
    });
    expect(text).toContain('  state "Outer" as s0 {\n    state s1 <<choice>>\n  }\n');
    expect(text).toContain('%% text of choice c: Which');
  });

  it('is a <<choice>> in PlantUML', () => {
    const text = renderStateDiagramPlantUml(diagram);
    expect(text).toContain('\nstate s2 <<choice>>\n');
    expect(text).toContain('\ns2 --> s4 : [else]\n');
  });

  it('is reported and drawn as added by the comparison', () => {
    const { changes } = diffStateDiagrams(withoutChoice, diagram);
    expect(changes).toContainEqual(expect.objectContaining({ id: 'check', change: 'added' }));
    const plain = renderStateDiagramSvg(diagram);
    const compared = renderStateDiagramDiffSvg(withoutChoice, diagram);
    expect(compared).not.toBe(plain);
    expect(compared).toMatch(/<path d="M[^"]*Z" fill="/);
  });
});
