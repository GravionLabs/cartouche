import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { addState } from './edits';
import { layoutStateDiagram } from './layout';
import { drawStateTransitions } from './transitions';
import { validateStateDiagram } from './validate';
import { stateDiagramViewKind as kind } from './view-kind';

const PLAIN = `kind: state-diagram
version: 1
name: Order
states:
  - id: start
    type: initial
  - id: open
    name: Open
  - id: paid
    name: Paid
transitions:
  - id: begins
    from: start
    to: open
  - id: pay
    from: open
    to: paid
    trigger: payment received
`;

const ANNOTATED = `${PLAIN}annotations:
  - id: why
    type: note
    text: Paid by the bank.
    to: paid
  - id: how
    type: note
    text: Over the webhook.
    to: pay
  - id: phase
    type: frame
    name: Phase 1
    around:
      - open
      - paid
`;

const read = (text: string) => kind.parse(text).model;
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('notes and frames of a state diagram', () => {
  it('are written as they were read, as YAML and as JSON', async () => {
    const model = read(ANNOTATED);
    const json = kind.exporters.find(({ id }) => id === 'json')!;

    expect(kind.serialize(model)).toBe(ANNOTATED);
    expect(read(String((await json.export(model, { baseName: 'order' }))[0]!.content))).toEqual(
      model,
    );
  });

  it('report what they name and the diagram does not have', () => {
    const model = read(`${PLAIN}annotations:
  - id: lost
    type: note
    text: Lost
    to: gone
  - id: twice
    type: frame
    around: [open, open, gone]
`);

    expect(validateStateDiagram(model).map(({ code, path }) => [code, path.join('.')])).toEqual([
      ['unknown-note-target', 'annotations.0.to'],
      ['repeated-frame-element', 'annotations.1.around.1'],
      ['unknown-frame-element', 'annotations.1.around.2'],
    ]);
  });

  it('are placed around the states, which stay where they were', () => {
    const plain = kind.layout(read(PLAIN));
    const layout = kind.layout(read(ANNOTATED));
    const { notes, frames, lines } = layout.annotations!;

    for (const [id, rect] of plain.elements) expect(layout.elements.get(id)).toEqual(rect);
    for (const note of notes.values()) {
      for (const id of ['start', 'open', 'paid']) {
        expect(overlap(note, plain.elements.get(id)!)).toBe(false);
      }
    }
    expect([...lines.keys()]).toEqual(['why', 'how']);
    const frame = frames.get('phase')!.box;
    for (const id of ['open', 'paid']) {
      const state = plain.elements.get(id)!;
      expect(frame.x).toBeLessThan(state.x);
      expect(frame.y + frame.height).toBeGreaterThan(state.y + state.height);
    }
    expect(kind.pathOf(read(ANNOTATED), 'phase')).toEqual(['annotations', 2]);
    expect(kind.elementAt(read(ANNOTATED), ['annotations', 0])).toBe('why');
  });

  it('cover no label of a transition with a note', () => {
    const model = read(`${PLAIN}annotations:
  - id: how
    type: note
    text: Over the webhook.
    to: pay
`);
    const layout = layoutStateDiagram(model);
    const { texts } = drawStateTransitions(model, layout);

    expect(texts).toHaveLength(1);
    for (const { box } of texts) {
      expect(overlap(layout.annotations!.notes.get('how')!, box)).toBe(false);
    }
  });

  it('are drawn in the picture and counted in its text alternative', () => {
    const svg = kind.svg(read(ANNOTATED), {});

    expect(svg).toContain('>Paid by the bank.</text>');
    expect(svg).toContain('>Phase 1</text>');
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('2 notes and 1 frame.');
    expect(kind.svg(read(PLAIN), {})).not.toContain('stroke-dasharray="4 3"');
  });

  it('keep their ids when a removed state has the same one', () => {
    const from = read(`${PLAIN}  - id: undo
    from: paid
    to: open
`);
    const to = read(`${PLAIN}annotations:
  - id: undo
    type: note
    text: There is no way back.
    to: paid
`);

    expect(kind.diffSvg!(from, to, {})).toContain('>There is no way back.</text>');
  });

  it('leave their ids to them when a new state is added', () => {
    const next = addState(read(ANNOTATED), { name: 'why' });

    expect(next.states.at(-1)!.id).toBe('why-2');
  });
});
