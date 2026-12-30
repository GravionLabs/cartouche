import { describe, expect, it } from 'vitest';
import { diffSequenceDiagrams } from './diff';
import { sequenceDiagramKind } from './kind';
import type { Fragment, Message, SequenceDiagram } from './model';

const message = (id: string): Message => ({ id, from: 'a', to: 'b', text: id, kind: 'sync' });
const alt: Fragment = {
  fragment: 'alt',
  label: 'in stock',
  messages: [message('save')],
  else: [{ label: 'sold out', messages: [message('refuse')] }],
};
const base: SequenceDiagram = {
  ...sequenceDiagramKind.create('Order'),
  participants: [
    { id: 'a', name: 'Customer', kind: 'actor' },
    { id: 'b', name: 'Shop', kind: 'control' },
  ],
  messages: [message('submit'), alt, message('bye')],
  notes: [{ on: ['b'], after: 'submit', text: 'checks' }],
};

describe('diffSequenceDiagrams', () => {
  it('finds nothing between equal diagrams', () => {
    expect(diffSequenceDiagrams(base, { ...base, messages: [...base.messages] }).changes).toEqual(
      [],
    );
  });

  it('counts the order of participants and messages as a change', () => {
    const other: SequenceDiagram = {
      ...base,
      participants: [...base.participants].reverse(),
      messages: [message('bye'), message('submit'), alt],
    };

    expect(diffSequenceDiagrams(base, other).changes).toEqual([
      {
        change: 'changed',
        element: 'participant',
        name: expect.any(String),
        id: expect.any(String),
        fields: [{ field: 'order', old: expect.any(String), new: expect.any(String) }],
      },
      {
        change: 'changed',
        element: 'message',
        name: 'bye',
        id: 'bye',
        fields: [{ field: 'order', old: 'after alt in stock', new: 'first' }],
      },
    ]);
  });

  describe('a swap beside an added or a removed sibling', () => {
    const participants = (...ids: string[]): SequenceDiagram => ({
      ...base,
      participants: ids.map((id) => ({ id, name: id.toUpperCase(), kind: 'actor' })),
      messages: [],
      notes: [],
    });
    const messages = (...ids: string[]): SequenceDiagram => ({
      ...base,
      messages: ids.map(message),
      notes: [],
    });
    const orderOf = (from: SequenceDiagram, to: SequenceDiagram) =>
      diffSequenceDiagrams(from, to).changes.filter(({ change }) => change === 'changed');
    const moved = (element: string, name: string, id: string, old: string, now: string) => ({
      change: 'changed',
      element,
      name,
      id,
      fields: [{ field: 'order', old, new: now }],
    });

    it('shows the move of a participant, with one added', () => {
      expect(orderOf(participants('a', 'b'), participants('x', 'b', 'a'))).toEqual([
        moved('participant', 'B', 'b', 'after A', 'first'),
      ]);
    });

    it('shows the move of a participant, with one removed', () => {
      expect(orderOf(participants('x', 'a', 'b'), participants('b', 'a'))).toEqual([
        moved('participant', 'B', 'b', 'after A', 'first'),
      ]);
    });

    it('shows the move of a message, with one added', () => {
      expect(orderOf(messages('m1', 'm2'), messages('m0', 'm2', 'm1'))).toEqual([
        moved('message', 'm2', 'm2', 'after m1', 'first'),
      ]);
    });

    it('shows the move of a message, with one removed', () => {
      expect(orderOf(messages('m0', 'm1', 'm2'), messages('m2', 'm1'))).toEqual([
        moved('message', 'm2', 'm2', 'after m1', 'first'),
      ]);
    });

    it('tells two neighbors with the same text apart', () => {
      const of = (...ids: string[]): SequenceDiagram => ({
        ...base,
        messages: ids.map((id) => ({ ...message(id), text: id === 'm' ? 'move' : 'same' })),
        notes: [],
      });

      expect(orderOf(of('p', 'm', 'q', 'r'), of('p', 'q', 'm', 'r'))).toEqual([
        moved('message', 'same', 'q', 'after move', 'after same'),
      ]);
      expect(orderOf(of('p', 'm', 'q', 'r', 's'), of('p', 'q', 'r', 'm', 's'))).toEqual([
        moved('message', 'move', 'm', 'after same', 'after another same'),
      ]);
    });
  });

  it('lists added, removed and changed participants, messages and notes', () => {
    const other: SequenceDiagram = {
      ...base,
      participants: [base.participants[0]!, { id: 'c', name: 'Store', kind: 'database' }],
      messages: [{ ...message('submit'), text: 'order', activate: true }, alt],
      notes: [
        { on: ['b'], after: 'submit', text: 'checks stock' },
        { on: ['a'], text: 'new' },
      ],
    };

    expect(diffSequenceDiagrams(base, other).changes).toEqual([
      { change: 'removed', element: 'participant', name: 'Shop', id: 'b' },
      { change: 'added', element: 'participant', name: 'Store', id: 'c' },
      { change: 'removed', element: 'message', name: 'bye', id: 'bye' },
      {
        change: 'changed',
        element: 'message',
        name: 'order',
        id: 'submit',
        fields: [
          { field: 'text', old: 'submit', new: 'order' },
          { field: 'activate', old: false, new: true },
        ],
      },
      { change: 'added', element: 'note', name: 'new', id: '@notes[1]' },
      {
        change: 'changed',
        element: 'note',
        name: 'checks stock',
        id: '@notes[0]',
        fields: [{ field: 'text', old: 'checks', new: 'checks stock' }],
      },
    ]);
  });

  it('keeps a fragment that changed, and says when a message moves into it', () => {
    const other: SequenceDiagram = {
      ...base,
      messages: [
        message('submit'),
        { ...alt, label: 'available', messages: [message('save'), message('bye')] },
      ],
    };

    expect(diffSequenceDiagrams(base, other).changes).toEqual([
      {
        change: 'changed',
        element: 'fragment',
        name: 'alt available',
        id: '@messages[1]',
        fields: [{ field: 'label', old: 'in stock', new: 'available' }],
      },
      {
        change: 'changed',
        element: 'message',
        name: 'bye',
        id: 'bye',
        fields: [{ field: 'within', old: null, new: 'alt available' }],
      },
    ]);
  });

  it('lists a new fragment around a message, and the message as moved', () => {
    const other: SequenceDiagram = {
      ...base,
      messages: [{ fragment: 'opt', messages: [message('submit')] }, alt, message('bye')],
    };

    expect(diffSequenceDiagrams(base, other).changes).toEqual([
      { change: 'added', element: 'fragment', name: 'opt', id: '@messages[0]' },
      {
        change: 'changed',
        element: 'message',
        name: 'submit',
        id: 'submit',
        fields: [{ field: 'within', old: null, new: 'opt' }],
      },
    ]);
  });

  describe('the branches of a fragment', () => {
    const later = { label: 'z', messages: [message('m2'), message('m3')] };
    const first = { label: 'y', messages: [message('m4')] };
    const of = (...branches: NonNullable<Fragment['else']>): SequenceDiagram => ({
      ...base,
      messages: [{ fragment: 'alt', label: 'x', messages: [message('m1')], else: branches }],
    });
    const changedElse = (old: string[], now: string[]) => ({
      change: 'changed',
      element: 'fragment',
      name: 'alt x',
      id: '@messages[0]',
      fields: [{ field: 'else', old, new: now }],
    });

    it('does not move the messages of a branch when one is inserted before it', () => {
      expect(diffSequenceDiagrams(of(later), of(first, later)).changes).toEqual([
        { change: 'added', element: 'message', name: 'm4', id: 'm4' },
        changedElse(['z'], ['y', 'z']),
      ]);
    });

    it('does not move the messages of a branch when one before it is removed', () => {
      expect(diffSequenceDiagrams(of(first, later), of(later)).changes).toEqual([
        { change: 'removed', element: 'message', name: 'm4', id: 'm4' },
        changedElse(['y', 'z'], ['z']),
      ]);
    });

    it('counts a new order of the branches, also when the labels do not show it', () => {
      const one = { messages: [message('m2')] };
      const two = { messages: [message('m3')] };

      expect(diffSequenceDiagrams(of(one, two), of(two, one)).changes).toEqual([
        {
          change: 'changed',
          element: 'fragment',
          name: 'alt x',
          id: '@messages[0]',
          fields: [{ field: 'branches', old: [1, 2, 3], new: [1, 3, 2] }],
        },
      ]);
    });

    it('says that a message moved to another branch of the same label', () => {
      const one = { label: 'z', messages: [message('m2'), message('m3')] };
      const two = { label: 'z', messages: [message('m4')] };
      const other = of(
        { label: 'z', messages: [message('m2')] },
        { label: 'z', messages: [message('m4'), message('m3')] },
      );

      expect(diffSequenceDiagrams(of(one, two), other).changes).toEqual([
        {
          change: 'changed',
          element: 'message',
          name: 'm3',
          id: 'm3',
          fields: [
            { field: 'within', old: 'alt x, else z', new: 'alt x, else z (another branch)' },
          ],
        },
      ]);
    });
  });

  it('says that a message moved to another fragment of the same kind and label', () => {
    const opt = (...ids: string[]): Fragment => ({
      fragment: 'opt',
      label: 'x',
      messages: ids.map(message),
    });
    const of = (...messages: Fragment[]): SequenceDiagram => ({ ...base, messages });

    expect(
      diffSequenceDiagrams(
        of(opt('m1', 'm2'), opt('m3', 'm4')),
        of(opt('m1'), opt('m3', 'm4', 'm2')),
      ).changes,
    ).toEqual([
      {
        change: 'changed',
        element: 'message',
        name: 'm2',
        id: 'm2',
        fields: [{ field: 'within', old: 'opt x', new: 'another opt x' }],
      },
    ]);
  });
});

describe('diffSequenceDiagrams of notes and frames', () => {
  it('lists those of the annotations after the own notes', () => {
    const now: SequenceDiagram = {
      ...base,
      notes: [{ on: ['b'], after: 'submit', text: 'checks twice' }],
      annotations: [{ id: 'n', type: 'note', text: 'Why', to: 'submit' }],
    };

    expect(
      diffSequenceDiagrams(base, now).changes.map(({ change, element, name }) => [
        change,
        element,
        name,
      ]),
    ).toEqual([
      ['changed', 'note', 'checks twice'],
      ['added', 'note', 'Why'],
    ]);
  });
});
