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
  notes: [{ on: 'b', after: 'submit', text: 'checks' }],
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
        fields: [{ field: 'order', old: expect.any(Number), new: expect.any(Number) }],
      },
      {
        change: 'changed',
        element: 'message',
        name: 'bye',
        id: 'bye',
        fields: [{ field: 'order', old: 3, new: 1 }],
      },
    ]);
  });

  it('lists added, removed and changed participants, messages and notes', () => {
    const other: SequenceDiagram = {
      ...base,
      participants: [base.participants[0]!, { id: 'c', name: 'Store', kind: 'database' }],
      messages: [{ ...message('submit'), text: 'order', activate: true }, alt],
      notes: [
        { on: 'b', after: 'submit', text: 'checks stock' },
        { on: 'a', text: 'new' },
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
});
