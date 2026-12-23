import { overlaps } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { copyStateElements, pasteStateElements } from './clipboard';
import { layoutStateDiagram } from './layout';
import { parseStateDiagram } from './parse';
import { serializeStateDiagram } from './serialize';

const diagram = parseStateDiagram(`kind: state-diagram
version: 1
name: Order
states:
  - id: draft
    name: Draft
    parent: open
    entry: reset
    position: { x: 40, y: 80 }
  - id: open
    name: Open
    color: blue
  - id: ready
    name: Ready
    parent: open
    position: { x: 40, y: 240 }
  - { id: other, name: Other, position: { x: 600, y: 80 } }
transitions:
  - { id: check, from: draft, to: ready, trigger: check, guard: valid, action: note }
  - { id: close, from: open, to: other }
`);

const state = (d: typeof diagram, id: string) => d.states.find((s) => s.id === id)!;

describe('copying a part of a state diagram', () => {
  it('takes a state with those inside and the transitions between them', () => {
    const copy = copyStateElements(diagram, ['open'])!;

    expect(copy.states.map((s) => [s.id, s.parent])).toEqual([
      ['draft', 'open'],
      ['open', undefined],
      ['ready', 'open'],
    ]);
    expect(copy.transitions.map((t) => t.id)).toEqual(['check']);
    expect(parseStateDiagram(serializeStateDiagram(copy))).toEqual(copy);
  });

  it('leaves out a parent that is not copied', () => {
    const copy = copyStateElements(diagram, ['ready', 'check'])!;

    expect(copy.states).toEqual([
      { id: 'ready', type: 'state', name: 'Ready', position: { x: 40, y: 240 } },
    ]);
    expect(copy.transitions).toEqual([]);
  });

  it('takes nothing without a selected state', () => {
    expect(copyStateElements(diagram, ['check'])).toBeUndefined();
  });

  it('pastes under new ids, inside each other as they were', () => {
    const { diagram: next, ids } = pasteStateElements(
      diagram,
      copyStateElements(diagram, ['open'])!,
    );

    expect(ids).toEqual(['draft-2', 'open-2', 'ready-2', 'draft-ready']);
    expect(state(next, 'draft-2')).toMatchObject({ parent: 'open-2', entry: 'reset' });
    expect(state(next, 'open-2')).toMatchObject({ color: 'blue' });
    expect(state(next, 'open-2').parent).toBeUndefined();
    expect(next.transitions.at(-1)).toMatchObject({
      from: 'draft-2',
      to: 'ready-2',
      trigger: 'check',
      guard: 'valid',
      action: 'note',
    });
    expect(next.states.slice(0, diagram.states.length)).toEqual(diagram.states);
    const { elements } = layoutStateDiagram(next);
    for (const other of ['open', 'other']) {
      expect(overlaps(elements.get('open-2')!, elements.get(other)!)).toBe(false);
    }
  });

  it('puts the copy of a state inside another into the same one, clear of the rest', () => {
    const { diagram: next } = pasteStateElements(diagram, copyStateElements(diagram, ['ready'])!);

    expect(state(next, 'ready-2').parent).toBe('open');
    const { elements } = layoutStateDiagram(next);
    for (const other of ['draft', 'ready', 'other']) {
      expect(overlaps(elements.get('ready-2')!, elements.get(other)!)).toBe(false);
    }
    expect(overlaps(elements.get('open')!, elements.get('other')!)).toBe(false);
  });

  it('pastes into another diagram around the middle of the view', () => {
    const empty = parseStateDiagram('kind: state-diagram\nversion: 1\nname: Empty\n');

    const { diagram: next, ids } = pasteStateElements(
      empty,
      copyStateElements(diagram, ['other'])!,
      { x: 500, y: 500 },
    );

    expect(ids).toEqual(['other']);
    const rect = layoutStateDiagram(next).elements.get('other')!;
    expect(rect.x + rect.width / 2).toBeCloseTo(500, -1);
    expect(rect.y + rect.height / 2).toBeCloseTo(500, -1);
  });
});
