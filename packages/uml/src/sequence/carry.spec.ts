import { describe, expect, it } from 'vitest';
import {
  addFragment,
  addMessage,
  addNote,
  changeFragment,
  changeNote,
  dissolveFragment,
  removeFragment,
  removeMessage,
  removeNote,
} from './edits';
import { sequenceDiagramKind } from './kind';
import type { SequenceDiagram } from './model';

const carry = (from: SequenceDiagram, to: SequenceDiagram, ...ids: string[]) =>
  sequenceDiagramKind.carry!(from, to, ids);

const message = (id: string) => ({ id, from: 'a', to: 'a', kind: 'sync' as const });

const diagram: SequenceDiagram = {
  kind: 'sequence-diagram',
  version: 1,
  name: 'S',
  participants: [{ id: 'a', name: 'A', kind: 'actor' }],
  messages: [message('m1'), { fragment: 'loop', label: 'retry', messages: [message('m2')] }],
  notes: [
    { on: ['a'], text: 'first' },
    { on: ['a'], after: 'm2', text: 'second' },
  ],
};

const fragment = '@messages[1]';
const first = '@notes[0]';
const second = '@notes[1]';

describe('carry of a sequence diagram', () => {
  it('follows fragments and notes that move', () => {
    let next = addMessage(diagram, { from: 'a', to: 'a', kind: 'sync' }, { index: 0 });
    next = addNote(next, { on: ['a'], text: 'new' });
    next = { ...next, notes: [next.notes!.at(-1)!, ...next.notes!.slice(0, -1)] };

    expect(carry(diagram, next, 'a', 'm1', fragment, second)).toEqual([
      'a',
      'm1',
      '@messages[2]',
      '@notes[2]',
    ]);
  });

  it('leaves out what is gone, also when its id names another one now', () => {
    expect(carry(diagram, removeNote(diagram, first), first, second)).toEqual([first]);
    expect(carry(diagram, removeNote(diagram, first), first)).toEqual([]);
    const two = addFragment(diagram, { fragment: 'opt' });
    expect(carry(two, removeFragment(two, fragment), fragment)).toEqual([]);
    expect(carry(diagram, removeMessage(diagram, 'm1'), 'm1')).toEqual([]);
  });

  it('follows a changed fragment and a changed note', () => {
    let next = changeFragment(diagram, fragment, { label: 'again' });
    next = addMessage(next, { from: 'a', to: 'a', kind: 'sync' }, { fragment });
    next = removeMessage(next, 'm1');
    next = changeNote(next, first, { text: 'other' });

    expect(carry(diagram, next, fragment, first, second)).toEqual(['@messages[0]', first, second]);
  });

  it('follows a note of which only the participants changed', () => {
    const two: SequenceDiagram = {
      ...diagram,
      participants: [...diagram.participants!, { id: 'b', name: 'B', kind: 'actor' }],
    };
    const next = changeNote(two, first, { on: ['a', 'b'] });

    expect(carry(two, next, first)).toEqual([first]);
  });

  it('does not give the selection of a dissolved fragment to the one inside', () => {
    const nested: SequenceDiagram = {
      ...diagram,
      messages: [
        {
          fragment: 'loop',
          messages: [{ fragment: 'loop', label: 'x', messages: [message('m2')] }],
        },
      ],
    };
    const next = changeFragment(dissolveFragment(nested, '@messages[0]'), '@messages[0]', {
      label: 'y',
    });

    expect(carry(nested, next, '@messages[0]')).toEqual([]);
  });

  it('leaves out a note that could be either of two', () => {
    const next: SequenceDiagram = {
      ...diagram,
      notes: [
        { on: ['a'], text: 'changed' },
        { on: ['a'], after: 'm1', text: 'first' },
      ],
    };

    expect(carry(diagram, next, first)).toEqual([]);
  });

  it('keeps one of two equal ones only while both are there', () => {
    const twice = addNote(diagram, { on: ['a'], text: 'first' });

    expect(carry(twice, removeNote(twice, second), '@notes[2]')).toEqual([second]);
    expect(carry(twice, removeNote(twice, first), first)).toEqual([]);
  });
});
