// Notes over one, two and all participants, through every part of the kind.

import {
  addNote,
  changeNote,
  copySequenceElements,
  cutSequenceElements,
  layoutSequenceDiagram,
  parseSequenceDiagram,
  pasteSequenceElements,
  readSequenceDiagramMermaid,
  removeParticipant,
  renderSequenceDiagramDiffSvg,
  renderSequenceDiagramMermaid,
  renderSequenceDiagramPlantUml,
  sequenceDiagramKind,
  serializeSequenceDiagram,
  validateSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const HEAD = `kind: sequence-diagram
version: 1
name: A
participants:
  - id: a
    name: A
    kind: participant
  - id: b
    name: B
    kind: participant
  - id: c
    name: C
    kind: participant
messages:
  - id: m
    from: a
    to: c
    kind: sync
`;

const FILE = `${HEAD}notes:
  - on: b
    text: one
  - on:
      - c
      - a
    after: m
    text: two
  - on:
      - a
      - b
      - c
    after: m
    text: all
`;

const diagram = parseSequenceDiagram(FILE);
const onOf = ({ notes = [] }: typeof diagram) => notes.map(({ on }) => on);
const withNotes = (notes: string) => parseSequenceDiagram(`${HEAD}notes:\n${notes}`);

describe('a note over several participants', () => {
  it('is read as a list and written as it was, one participant without a list', () => {
    expect(onOf(diagram)).toEqual([['b'], ['c', 'a'], ['a', 'b', 'c']]);
    expect(serializeSequenceDiagram(diagram)).toBe(FILE);
  });

  it('is written without a list when the file has one with a single participant', () => {
    const one = withNotes('  - {on: [a], text: t}\n');
    expect(serializeSequenceDiagram(one)).toBe(`${HEAD}notes:\n  - on: a\n    text: t\n`);
  });

  it('is refused without a participant', () => {
    expect(() => withNotes('  - {on: [], text: t}\n')).toThrow(/at least one participant/);
  });

  it('reaches from the first to the last of them in the order of the diagram', () => {
    const { elements, lifelines } = layoutSequenceDiagram(diagram);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => lifelines.get(id)!.x);
    for (const id of ['@notes[1]', '@notes[2]']) {
      const rect = elements.get(id)!;
      expect(rect.x).toBe(a! - 24);
      expect(rect.x + rect.width).toBe(c! + 24);
    }
    // A note at one participant stands beside its lifeline.
    expect(elements.get('@notes[0]')!.x).toBeGreaterThan(b!);
  });

  it('makes room for a long text and reaches over the known participants alone', () => {
    const long = 'a very long text of a note '.repeat(8);
    const { elements, lifelines } = layoutSequenceDiagram(
      withNotes(`  - {on: [gone, b, c], text: ${long}}\n`),
    );
    const rect = elements.get('@notes[0]')!;
    expect(rect.x).toBeCloseTo(lifelines.get('b')!.x - 24);
    expect(rect.x + rect.width).toBeCloseTo(lifelines.get('c')!.x + 24);
  });

  it('is reported for an unknown and a repeated participant', () => {
    const findings = validateSequenceDiagram(
      withNotes('  - {on: [a, gone, a], text: t}\n  - {on: [x, x], text: t}\n'),
    );
    expect(findings.map(({ severity, code, path }) => [severity, code, path.join('.')])).toEqual([
      ['error', 'unknown-participant', 'notes.0.on.1'],
      ['warning', 'repeated-participant', 'notes.0.on.2'],
      ['error', 'unknown-participant', 'notes.1.on.0'],
      ['warning', 'repeated-participant', 'notes.1.on.1'],
    ]);
  });

  it('loses a deleted participant, and goes with the last one', () => {
    expect(onOf(removeParticipant(diagram, 'b'))).toEqual([
      ['c', 'a'],
      ['a', 'c'],
    ]);
    const left = removeParticipant(removeParticipant(diagram, 'a'), 'c');
    expect(onOf(left)).toEqual([['b'], ['b']]);
    expect(removeParticipant(left, 'b').notes).toBeUndefined();
  });

  it('is added and changed with participants of the diagram only, each once', () => {
    const added = addNote(diagram, { on: ['b', 'a', 'b'], text: 't' });
    expect(onOf(added).at(-1)).toEqual(['b', 'a']);
    expect(addNote(diagram, { on: ['a', 'gone'], text: 't' })).toBe(diagram);
    expect(addNote(diagram, { on: [], text: 't' })).toBe(diagram);
    expect(onOf(changeNote(diagram, '@notes[0]', { on: ['a', 'b', 'a'] }))[0]).toEqual(['a', 'b']);
    for (const on of [[], ['b'], ['b', 'gone'], undefined]) {
      expect(changeNote(diagram, '@notes[0]', { on })).toBe(diagram);
    }
  });

  it('is copied with its participants and pasted under their ids there', () => {
    const copy = copySequenceElements(diagram, ['m'])!;
    expect(copy.participants.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    const empty = sequenceDiagramKind.create('B');
    const { diagram: pasted } = pasteSequenceElements(empty, copy);
    const ids = pasted.participants.map(({ id }) => id);
    expect(onOf(pasted)).toEqual([[ids[2], ids[0]], ids]);
    expect(onOf(cutSequenceElements(diagram, ['m']))).toEqual([['b']]);
    expect(onOf(cutSequenceElements(diagram, ['a']))).toEqual([['b'], ['c'], ['b', 'c']]);
  });

  it('is changed, not replaced, when it loses a participant', () => {
    const { changes } = sequenceDiagramKind.diff!(diagram, removeParticipant(diagram, 'b'));
    expect(
      changes.filter(({ element }) => element === 'note').map(({ change, name }) => [change, name]),
    ).toEqual([
      ['removed', 'one'],
      ['changed', 'all'],
    ]);
    expect(renderSequenceDiagramDiffSvg(diagram, removeParticipant(diagram, 'b'))).toContain('all');
  });

  it('is written to Mermaid and PlantUML over its first and last participant', () => {
    const mermaid = renderSequenceDiagramMermaid(diagram);
    expect(mermaid).toContain('note over p1: one');
    expect(mermaid).toContain('note over p0,p2: two');
    expect(mermaid).toContain('note over p0,p2: all');
    const plantUml = renderSequenceDiagramPlantUml(diagram);
    expect(plantUml).toContain('note over p1 : one');
    expect(plantUml).toContain('note over p0, p2 : two');
  });

  it('is written over the known participants, and PlantUML names the others', () => {
    const partly = withNotes('  - {on: [gone, b], text: t}\n');
    expect(renderSequenceDiagramMermaid(partly)).toContain('note over p1: t');
    expect(renderSequenceDiagramPlantUml(partly)).toContain(
      "' unknown participants of the note below: gone\nnote over p1 : t",
    );
  });

  it('is kept when Mermaid is read, without a notice', () => {
    const { model, notes } = readSequenceDiagramMermaid(
      'sequenceDiagram\n  participant A\n  participant B\n  note over B,A: t\n  note over A,A: u\n',
    );
    expect(model.notes).toEqual([
      { on: ['B', 'A'], text: 't' },
      { on: ['A'], text: 'u' },
    ]);
    expect(notes).toEqual([]);
  });
});
