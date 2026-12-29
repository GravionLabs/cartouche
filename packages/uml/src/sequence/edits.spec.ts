import { describe, expect, it } from 'vitest';
import {
  addBranch,
  addFragment,
  addMessage,
  addNote,
  addParticipant,
  changeBranch,
  changeFragment,
  changeMessage,
  changeNote,
  changeParticipant,
  dissolveFragment,
  type Fragment,
  moveMessage,
  moveParticipant,
  parseSequenceDiagram,
  removeBranch,
  removeFragment,
  removeMessage,
  removeNote,
  removeParticipant,
  type SequenceDiagram,
  type SequenceItem,
  serializeSequenceDiagram,
  wrapInFragment,
} from '@gravionlabs/cartouche-uml';

/** Frozen all the way down, so that an edit that writes into its input fails. */
const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

const diagram: SequenceDiagram = freeze({
  kind: 'sequence-diagram',
  version: 1,
  name: 'A',
  participants: [
    { id: 'a', name: 'A', kind: 'actor' },
    { id: 'b', name: 'B', kind: 'participant' },
    { id: 'c', name: 'C', kind: 'participant' },
  ],
  messages: [
    { id: 'one', from: 'a', to: 'b', kind: 'sync' },
    {
      fragment: 'alt',
      messages: [
        { id: 'two', from: 'b', to: 'c', kind: 'sync' },
        { fragment: 'loop', messages: [{ id: 'three', from: 'c', to: 'c', kind: 'sync' }] },
      ],
      else: [{ label: 'no', messages: [{ id: 'four', from: 'b', to: 'a', kind: 'reply' }] }],
    },
    { id: 'five', from: 'b', to: 'a', kind: 'reply' },
  ],
  notes: [
    { on: ['a'], after: 'three', text: 'n' },
    { on: ['c'], text: 'gone with c' },
  ],
});

const ALT = '@messages[1]';
const LOOP = '@messages[1].messages[1]';

/** The ids of messages, fragments as `kind(…|…)`. */
const shape = (items: readonly SequenceItem[]): string =>
  items
    .map((item) =>
      'fragment' in item
        ? `${item.fragment}(${[item, ...(item.else ?? [])].map((b) => shape(b.messages)).join('|')})`
        : item.id,
    )
    .join(' ');

const readable = (d: SequenceDiagram) =>
  expect(parseSequenceDiagram(serializeSequenceDiagram(d))).toEqual(d);

describe('edits of a sequence diagram', () => {
  it('adds participants, messages, fragments and notes', () => {
    let next = addParticipant(diagram, { name: 'D', kind: 'database' });
    next = addMessage(next, { from: 'a', to: 'participant-1', kind: 'sync', text: '' });
    next = addMessage(
      next,
      { from: 'a', to: 'a', kind: 'async', activate: true },
      { fragment: ALT, branch: 1, index: 0 },
    );
    next = addFragment(next, { fragment: 'opt', label: 'x' }, { fragment: LOOP });
    next = addNote(next, { on: ['b'], after: 'message-1', text: 't' });
    expect(shape(next.messages)).toBe(
      'one alt(two loop(three opt())|message-2 four) five message-1',
    );
    expect(next.notes).toHaveLength(3);
    readable(next);
  });

  it('changes elements', () => {
    let next = changeParticipant(diagram, 'a', { name: 'X', kind: 'boundary' });
    next = changeMessage(next, 'two', { text: 'hello', activate: true, to: 'a' });
    next = changeFragment(next, LOOP, { fragment: 'par', label: 'each' });
    next = changeBranch(next, ALT, 0, { label: undefined });
    next = changeNote(next, '@notes[0]', { after: undefined, text: 'm' });
    expect(next.participants[0]).toEqual({ id: 'a', name: 'X', kind: 'boundary' });
    expect(next.notes![0]).toEqual({ on: ['a'], text: 'm' });
    const alt = next.messages[1]!;
    expect(alt).toMatchObject({
      messages: [
        { id: 'two', text: 'hello', activate: true, to: 'a' },
        { fragment: 'par', label: 'each' },
      ],
    });
    expect('label' in (alt as Fragment).else![0]!).toBe(false);
    readable(next);
  });

  it('removes a participant with its messages and notes', () => {
    const next = removeParticipant(diagram, 'c');
    expect(shape(next.messages)).toBe('one alt(loop()|four) five');
    // The note behind a removed message follows the one before.
    expect(next.notes).toEqual([{ on: ['a'], after: 'one', text: 'n' }]);
    expect(removeParticipant(diagram, 'a').notes).toEqual([{ on: ['c'], text: 'gone with c' }]);
    readable(next);
  });

  it('removes messages, fragments, branches and notes without dangling anchors', () => {
    expect(removeMessage(diagram, 'three').notes![0]!.after).toBe('two');
    const fragment = removeFragment(diagram, ALT);
    expect(shape(fragment.messages)).toBe('one five');
    expect(fragment.notes![0]!.after).toBe('one');
    const branch = removeBranch(diagram, ALT, 0);
    expect(shape(branch.messages)).toBe('one alt(two loop(three)) five');
    expect('else' in branch.messages[1]!).toBe(false);
    const all = removeMessage(removeMessage(diagram, 'one'), 'two');
    expect(removeMessage(all, 'three').notes![0]).toEqual({ on: ['a'], text: 'n' });
    const none = removeNote(removeNote(diagram, '@notes[1]'), '@notes[0]');
    expect('notes' in none).toBe(false);
  });

  it('moves participants and messages', () => {
    expect(moveParticipant(diagram, 'c', 0).participants.map(({ id }) => id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    const move = (id: string, place: Parameters<typeof moveMessage>[2]) =>
      shape(moveMessage(diagram, id, place).messages);
    expect(move('five', { index: 0 })).toBe('five one alt(two loop(three)|four)');
    expect(move('one', { fragment: LOOP })).toBe('alt(two loop(three one)|four) five');
    expect(move('three', {})).toBe('one alt(two loop()|four) five three');
    expect(move('two', { fragment: ALT, branch: 1, index: 1 })).toBe(
      'one alt(loop(three)|four two) five',
    );
  });

  it('adds branches, wraps entries into a fragment and dissolves it', () => {
    expect(shape(addBranch(diagram, LOOP, 'other').messages)).toBe(
      'one alt(two loop(three|)|four) five',
    );
    const wrapped = wrapInFragment(diagram, [LOOP, 'two'], { fragment: 'opt', label: 'o' });
    expect(shape(wrapped.messages)).toBe('one alt(opt(two loop(three))|four) five');
    readable(wrapped);
    expect(shape(wrapInFragment(diagram, ['one', ALT], { fragment: 'par' }).messages)).toBe(
      'par(one alt(two loop(three)|four)) five',
    );
    expect(shape(dissolveFragment(diagram, ALT).messages)).toBe('one two loop(three) four five');
    expect(shape(dissolveFragment(diagram, LOOP).messages)).toBe('one alt(two three|four) five');
  });

  it.each<[string, (d: SequenceDiagram) => SequenceDiagram]>([
    ['a participant without name', (d) => addParticipant(d, { name: '', kind: 'actor' })],
    ['a change to the same values', (d) => changeParticipant(d, 'a', { name: 'A' })],
    ['an empty name', (d) => changeParticipant(d, 'a', { name: '' })],
    ['removing an unknown participant', (d) => removeParticipant(d, 'x')],
    ['moving a participant to its place', (d) => moveParticipant(d, 'b', 1)],
    ['a message to nobody', (d) => addMessage(d, { from: 'a', to: 'x', kind: 'sync' })],
    [
      'a message into nothing',
      (d) => addMessage(d, { from: 'a', to: 'b', kind: 'sync' }, { fragment: 'one' }),
    ],
    ['a new end that is unknown', (d) => changeMessage(d, 'one', { to: 'x', text: 't' })],
    ['activate false', (d) => changeMessage(d, 'one', { activate: false })],
    ['removing an unknown message', (d) => removeMessage(d, 'x')],
    ['moving a message to its place', (d) => moveMessage(d, 'two', { fragment: ALT, index: 0 })],
    ['a branch that is not there', (d) => moveMessage(d, 'one', { fragment: ALT, branch: 2 })],
    ['an unknown fragment', (d) => changeFragment(d, 'one', { label: 'x' })],
    ['removing an unknown fragment', (d) => removeFragment(d, '@notes[0]')],
    ['dissolving an unknown fragment', (d) => dissolveFragment(d, '@messages[9]')],
    ['wrapping entries apart', (d) => wrapInFragment(d, ['one', 'five'], { fragment: 'opt' })],
    ['wrapping across lists', (d) => wrapInFragment(d, ['one', 'two'], { fragment: 'opt' })],
    ['wrapping nothing', (d) => wrapInFragment(d, [], { fragment: 'opt' })],
    ['removing an unknown branch', (d) => removeBranch(d, ALT, 3)],
    ['changing an unknown branch', (d) => changeBranch(d, ALT, 3, { label: 'x' })],
    ['a note on nobody', (d) => addNote(d, { on: ['x'], text: 't' })],
    ['a note after nothing', (d) => addNote(d, { on: ['a'], after: 'x', text: 't' })],
    ['an empty note text', (d) => changeNote(d, '@notes[0]', { text: '' })],
    ['an unknown note', (d) => removeNote(d, '@notes[9]')],
  ])('returns the diagram it got for %s', (_, edit) => {
    expect(edit(diagram)).toBe(diagram);
  });
});
