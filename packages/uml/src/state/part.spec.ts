import { describe, expect, it } from 'vitest';
import { stateDiagramKind } from './kind';
import { layoutStateDiagram } from './layout';
import { parseStateDiagram } from './parse';
import { renderStateDiagramSvg } from './svg';

// Without positions, so that the places of a part come from the layout of the whole diagram.
const diagram = parseStateDiagram(`kind: state-diagram
version: 1
name: Order
description: All of it.
states:
  - { id: top, name: Top }
  - { id: open, name: Open, parent: top }
  - { id: draft, name: Draft, parent: open }
  - { id: ready, name: Ready, parent: open }
  - { id: held, name: Held, parent: top }
  - { id: other, name: Other }
transitions:
  - { id: check, from: draft, to: ready }
  - { id: hold, from: open, to: held }
  - { id: close, from: top, to: other }
`);
const part = (ids: string[]) => stateDiagramKind.part!(diagram, ids);
const drawn = layoutStateDiagram(diagram).elements;

describe('the part of a state diagram', () => {
  it('has the selected states, all around them and the transitions between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['draft', 'ready'])!;

    expect(result.states.map((s) => [s.id, s.parent])).toEqual([
      ['top', undefined],
      ['open', 'top'],
      ['draft', 'open'],
      ['ready', 'open'],
    ]);
    expect(result.transitions.map((t) => t.id)).toEqual(['check']);
    expect(result.description).toBeUndefined();
    expect(JSON.stringify(diagram)).toBe(before);
    const { elements } = layoutStateDiagram(result);
    for (const id of ['draft', 'ready']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderStateDiagramSvg(result)).toContain('Draft');
  });

  it('takes what is inside a selected state, at its place', () => {
    const result = part(['open', 'held'])!;

    expect(result.states.map((s) => s.id)).toEqual(['top', 'open', 'draft', 'ready', 'held']);
    expect(result.transitions.map((t) => t.id)).toEqual(['check', 'hold']);
    const { elements } = layoutStateDiagram(result);
    for (const id of ['open', 'draft', 'ready', 'held']) {
      expect(elements.get(id)).toEqual(drawn.get(id));
    }
  });

  it('is none without a selected state', () => {
    expect(part([])).toBeUndefined();
    expect(part(['check', 'gone'])).toBeUndefined();
  });

  it('has the notes and frames that go with the selected states', () => {
    const annotated: typeof diagram = {
      ...diagram,
      annotations: [
        { id: 'n', type: 'note', text: 'Checked twice', to: 'check' },
        { id: 'm', type: 'note', text: 'Around', to: 'top' },
        { id: 'f', type: 'frame', around: ['draft', 'other'] },
        { id: 'loose', type: 'note', text: 'Loose' },
      ],
    };
    const of = (ids: string[]) =>
      stateDiagramKind.part!(annotated, ids)?.annotations?.map(({ id }) => id);

    expect(of(['draft', 'ready'])).toEqual(['n']);
    expect(of(['draft', 'other'])).toEqual(['f']);
    expect(of(['f'])).toEqual(['f']);
    expect(of(['loose'])).toEqual(['loose']);
    expect(of(['held'])).toBeUndefined();
  });
});
