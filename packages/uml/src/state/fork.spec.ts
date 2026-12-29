// @vitest-environment jsdom
// A fork and a join from the file to what is exported of them.

import {
  diffStateDiagrams,
  drawStateTransitions,
  layoutStateDiagram,
  parseStateDiagram,
  renderStateDiagramDiffSvg,
  renderStateDiagramMarkdown,
  renderStateDiagramMermaid,
  renderStateDiagramPlantUml,
  renderStateDiagramSvg,
  serializeStateDiagram,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { describeStateDiagram } from './describe';
import sample from '../../../../testdata/state-diagram/fork.uml.yaml?raw';

const diagram = parseStateDiagram(sample);
const withoutBars: StateDiagram = {
  ...diagram,
  states: diagram.states.filter(({ type }) => type !== 'fork' && type !== 'join'),
  transitions: [],
};

describe('a fork and a join', () => {
  it('are read without a name, found without a mistake and written as they were', () => {
    expect(diagram.states[1]).toStrictEqual({ id: 'split', type: 'fork' });
    expect(diagram.states[4]).toStrictEqual({ id: 'merge', type: 'join' });
    expect(stateDiagramKind.validate(diagram)).toEqual([]);
    expect(serializeStateDiagram(diagram)).toBe(sample);
  });

  it.each(['top-bottom', 'bottom-top', 'left-right', 'right-left'] as const)(
    'are bars across the direction %s, with their ways spread along them',
    (direction) => {
      const turned = { ...diagram, direction };
      const sideways = direction === 'left-right' || direction === 'right-left';
      const layout = layoutStateDiagram(turned);
      const { transitions } = drawStateTransitions(turned, layout);
      for (const [id, key, ids] of [
        ['split', 'from', ['pack', 'bill']],
        ['merge', 'to', ['packed', 'paid']],
      ] as const) {
        const box = layout.elements.get(id)!;
        expect([box.width, box.height]).toEqual(sideways ? [6, 96] : [96, 6]);
        const ends = ids.map((wanted) => {
          const { points } = transitions.find(({ transition }) => transition.id === wanted)!;
          return key === 'from' ? points[0]! : points.at(-1)!;
        });
        const along = ends.map((p) => (sideways ? p.y - box.y : p.x - box.x));
        expect(along.sort((a, b) => a - b)).toEqual([32, 64]);
        const sides = sideways ? [box.x, box.x + box.width] : [box.y, box.y + box.height];
        for (const end of ends) expect(sides).toContain(sideways ? end.x : end.y);
      }
    },
  );

  it('are as long as their ways need', () => {
    const states = ['a', 'b', 'c'].map((id) => ({ id, type: 'state' as const, name: id }));
    const layout = layoutStateDiagram({
      ...diagram,
      states: [{ id: 'f', type: 'fork' }, ...states],
      transitions: states.map(({ id }) => ({ id: `to-${id}`, from: 'f', to: id })),
    });
    expect(layout.elements.get('f')).toMatchObject({ width: 128, height: 6 });
  });

  it('are filled, in their color when they have one', () => {
    const { x, y, width } = layoutStateDiagram(diagram).elements.get('split')!;
    expect(renderStateDiagramSvg(diagram)).toContain(
      `<rect x="${x}" y="${y}" width="${width}" height="6" rx="2"`,
    );
    const colored = {
      ...diagram,
      states: diagram.states.map((s) =>
        s.id === 'split' ? { ...s, color: '#123456' as const } : s,
      ),
    };
    expect(renderStateDiagramSvg(colored)).toContain('rx="2" fill="#123456"');
  });

  it('are counted in the text alternative and marked in the Markdown', () => {
    expect(describeStateDiagram(diagram)).toBe('2 states, 1 fork, 1 join and 6 transitions.');
    const page = renderStateDiagramMarkdown(diagram, { baseName: 'a' });
    expect(page).toContain('| (fork) |');
    expect(page).toContain('| (join) |');
  });

  it('are <<fork>> and <<join>> in Mermaid, which Mermaid reads', async () => {
    const text = renderStateDiagramMermaid(diagram);
    expect(text).toContain('\n  state s1 <<fork>>\n');
    expect(text).toContain('\n  state s4 <<join>>\n');
    expect(text).toContain('\n  s1 --> s2\n');
    expect(text).toContain('\n  s3 --> s4\n');
    expect(text).not.toContain('%%');
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('are <<fork>> and <<join>> in PlantUML', () => {
    const text = renderStateDiagramPlantUml(diagram);
    expect(text).toContain('\nstate s1 <<fork>>\n');
    expect(text).toContain('\nstate s4 <<join>>\n');
  });

  it('are reported and drawn as added by the comparison', () => {
    const { changes } = diffStateDiagrams(withoutBars, diagram);
    for (const id of ['split', 'merge']) {
      expect(changes).toContainEqual(expect.objectContaining({ id, change: 'added' }));
    }
    const compared = renderStateDiagramDiffSvg(withoutBars, diagram);
    expect(compared).not.toBe(renderStateDiagramSvg(diagram));
    expect(compared.match(/height="6" rx="2"/g)).toHaveLength(2);
  });
});
