import { type SequenceDiagram, sequenceDiagramKind } from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import { describeSequenceDiagram } from './describe';

const aDiagram = (fields: Partial<SequenceDiagram>): SequenceDiagram => ({
  ...sequenceDiagramKind.create('A'),
  participants: ['a', 'b'].map((id) => ({ id, name: id, kind: 'participant' })),
  ...fields,
});
const message = (id: string, from = 'a', to = 'b') => ({ id, from, to, kind: 'sync' }) as const;

describe('describeSequenceDiagram', () => {
  it('counts participants, messages and fragments, also nested ones', () => {
    const diagram = aDiagram({
      messages: [
        message('1'),
        {
          fragment: 'alt',
          messages: [message('2'), { fragment: 'opt', messages: [message('3')] }],
          else: [{ messages: [message('4')] }],
        },
      ],
      notes: [{ on: ['a'], text: 'not counted' }],
    });
    expect(describeSequenceDiagram(diagram)).toBe('2 participants and 4 messages in 2 fragments.');
  });

  it('uses the singular', () => {
    const diagram = aDiagram({
      participants: [{ id: 'a', name: 'a', kind: 'actor' }],
      messages: [{ fragment: 'loop', messages: [message('1', 'a', 'a')] }],
    });
    expect(describeSequenceDiagram(diagram)).toBe('1 participant and 1 message in 1 fragment.');
  });

  it('leaves out what is zero', () => {
    expect(describeSequenceDiagram(aDiagram({}))).toBe('2 participants.');
    expect(
      describeSequenceDiagram(aDiagram({ messages: [{ fragment: 'opt', messages: [] }] })),
    ).toBe('2 participants in 1 fragment.');
  });

  it('counts no message from or to an unknown participant', () => {
    const diagram = aDiagram({ messages: [message('1', 'gone'), message('2', 'a', 'gone')] });
    expect(describeSequenceDiagram(diagram)).toBe('2 participants.');
  });

  it('says that a diagram is empty', () => {
    expect(describeSequenceDiagram(sequenceDiagramKind.create('A'))).toBe(
      'An empty sequence diagram.',
    );
  });
});
