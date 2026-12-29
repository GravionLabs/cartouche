// @vitest-environment jsdom
// A shallow history from the file to what is exported of it.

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
import sample from '../../../../testdata/state-diagram/history.uml.yaml?raw';

const diagram = parseStateDiagram(sample);
const withoutHistory: StateDiagram = {
  ...diagram,
  states: diagram.states.filter(({ id }) => id !== 'recall'),
  transitions: diagram.transitions.filter(({ id }) => id !== 'otherwise' && id !== 'resume'),
};
const changed = (fields: Partial<State>): StateDiagram => ({
  ...diagram,
  states: diagram.states.map((s) => (s.id === 'recall' ? { ...s, ...fields } : s)),
});

describe('a history', () => {
  it('is read without a name, found without a mistake and written as it was', () => {
    expect(diagram.states[5]).toStrictEqual({ id: 'recall', type: 'history', parent: 'playing' });
    expect(stateDiagramKind.validate(diagram)).toEqual([]);
    expect(serializeStateDiagram(diagram)).toBe(sample);
  });

  it('is a circle with an H, in its color', () => {
    const layout = layoutStateDiagram(diagram);
    const { x, y, width, height } = layout.elements.get('recall')!;
    expect([width, height]).toEqual([24, 24]);
    const svg = renderStateDiagramSvg(changed({ color: '#123456' }));
    expect(svg).toContain(`<circle cx="${x + 12}" cy="${y + 12}" r="12" fill="`);
    expect(svg).toMatch(/<circle [^>]*stroke="#123456"[^>]*\/><text [^>]*>H<\/text>/);
  });

  it('is named in the text alternative and marked in the Markdown', () => {
    expect(describeStateDiagram(diagram)).toBe(
      '4 states, 1 history and 6 transitions. In Playing: the initial state, Intro, Song and a history.',
    );
    const page = renderStateDiagramMarkdown(diagram, { baseName: 'a' });
    expect(page).toContain('| Paused | (history) | play |');
  });

  it('is a state named H in Mermaid, which Mermaid reads, and a comment says so', async () => {
    const text = renderStateDiagramMermaid(diagram);
    expect(text).toContain('\n    state "H" as s5\n');
    expect(text).toContain('\n    s5 --> s3\n');
    expect(text).toContain('%% Mermaid has no history: recall is written as a state named H');
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('is [H] of its state in PlantUML, at both ends of a transition', () => {
    const text = renderStateDiagramPlantUml(diagram);
    expect(text).toContain('\ns6 --> s1[H] : play\n');
    expect(text).toContain('\ns1[H] --> s3\n');
    expect(text).not.toContain('state s5');
  });

  it('keeps its hidden name as a comment, and says that one without a transition is not shown', () => {
    const text = renderStateDiagramPlantUml({
      ...changed({ name: 'Where' }),
      transitions: [],
    });
    expect(text).toContain("' text of s1[H]: Where");
    expect(text).toContain("' history recall without a transition: not shown");
    expect(text).not.toContain('-->');
  });

  it('is [H] without a state in PlantUML when it lies in none', () => {
    const text = renderStateDiagramPlantUml(changed({ parent: undefined }));
    expect(text).toContain('\ns6 --> [H] : play\n');
  });

  it('is reported and drawn as added by the comparison', () => {
    const { changes } = diffStateDiagrams(withoutHistory, diagram);
    expect(changes).toContainEqual(expect.objectContaining({ id: 'recall', change: 'added' }));
    expect(renderStateDiagramDiffSvg(withoutHistory, diagram)).toContain('>H</text>');
  });
});
