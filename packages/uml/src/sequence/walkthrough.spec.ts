import { describe, expect, it } from 'vitest';
import type { SequenceDiagram, SequenceItem } from './model';
import { walkSequenceDiagram } from './walkthrough';

const message = (id: string, from = 'a', to = 'b'): SequenceItem => ({
  id,
  from,
  to,
  kind: 'sync',
});

const diagram = (messages: readonly SequenceItem[]): SequenceDiagram => ({
  kind: 'sequence-diagram',
  version: 1,
  name: 'Walk',
  participants: [
    { id: 'a', name: 'A', kind: 'participant' },
    { id: 'b', name: 'B', kind: 'participant' },
  ],
  messages,
});

const ids = (walk: ReturnType<typeof walkSequenceDiagram>) =>
  walk.steps.map(({ message }) => message.id);

describe('walkSequenceDiagram', () => {
  it('has no steps for a diagram without messages', () => {
    expect(walkSequenceDiagram(diagram([]))).toEqual({ steps: [], choice: undefined });
  });

  it('enters fragments in order, a loop once, and every branch of a par', () => {
    const walk = walkSequenceDiagram(
      diagram([
        message('one'),
        {
          fragment: 'loop',
          label: 'each',
          messages: [{ fragment: 'opt', label: 'new', messages: [message('two')] }],
        },
        {
          fragment: 'par',
          messages: [message('three')],
          else: [{ messages: [message('four')] }],
        },
        { fragment: 'break', messages: [message('five')] },
        message('six'),
      ]),
    );

    expect(ids(walk)).toEqual(['one', 'two', 'three', 'four', 'five', 'six']);
    expect(walk.choice).toBeUndefined();
    expect(walk.steps[1]!.fragments).toEqual([
      { fragment: 'loop', label: 'each' },
      { fragment: 'opt', label: 'new' },
    ]);
  });

  const alt = diagram([
    message('before'),
    {
      fragment: 'alt',
      label: 'yes',
      messages: [message('then')],
      else: [{ label: 'no', messages: [message('other')] }],
    },
    message('after'),
  ]);

  it('stops at an alt until a branch is chosen', () => {
    const walk = walkSequenceDiagram(alt);

    expect(ids(walk)).toEqual(['before']);
    expect(walk.choice?.branches).toEqual(['yes', 'no']);
  });

  it('takes the chosen branch and goes on behind the alt', () => {
    const { elementId } = walkSequenceDiagram(alt).choice!;

    const first = walkSequenceDiagram(alt, new Map([[elementId, 0]]));
    const second = walkSequenceDiagram(alt, new Map([[elementId, 1]]));

    expect(ids(first)).toEqual(['before', 'then', 'after']);
    expect(ids(second)).toEqual(['before', 'other', 'after']);
    expect(second.steps[1]!.fragments).toEqual([{ fragment: 'alt', label: 'no' }]);
  });

  it('asks again for a branch that is not there, and for each alt in turn', () => {
    const nested = diagram([
      {
        fragment: 'alt',
        messages: [{ fragment: 'alt', messages: [], else: [{ messages: [message('deep')] }] }],
        else: [{ messages: [] }],
      },
    ]);
    const outer = walkSequenceDiagram(nested).choice!;
    const gone = walkSequenceDiagram(nested, new Map([[outer.elementId, 7]]));
    const inner = walkSequenceDiagram(nested, new Map([[outer.elementId, 0]])).choice!;

    expect(gone.choice).toEqual(outer);
    expect(inner.elementId).not.toBe(outer.elementId);
    expect(
      ids(
        walkSequenceDiagram(
          nested,
          new Map([
            [outer.elementId, 0],
            [inner.elementId, 1],
          ]),
        ),
      ),
    ).toEqual(['deep']);
  });

  it('asks nothing for an alt with one branch, and leaves out what is not drawn', () => {
    const walk = walkSequenceDiagram(
      diagram([{ fragment: 'alt', messages: [message('only'), message('lost', 'a', 'x')] }]),
    );

    expect(ids(walk)).toEqual(['only']);
    expect(walk.choice).toBeUndefined();
  });

  const critical = diagram([
    {
      fragment: 'critical',
      label: 'connect',
      messages: [message('try')],
      else: [{ label: 'timeout', messages: [message('retry')] }],
    },
    message('after'),
  ]);

  it('goes through the first branch of a critical, then asks for an option', () => {
    const walk = walkSequenceDiagram(critical);

    expect(ids(walk)).toEqual(['try']);
    expect(walk.choice).toMatchObject({ fragment: 'critical', branches: ['connect', 'timeout'] });
  });

  it('takes an option of a critical, or none', () => {
    const { elementId } = walkSequenceDiagram(critical).choice!;

    const none = walkSequenceDiagram(critical, new Map([[elementId, 0]]));
    const option = walkSequenceDiagram(critical, new Map([[elementId, 1]]));

    expect(ids(none)).toEqual(['try', 'after']);
    expect(ids(option)).toEqual(['try', 'retry', 'after']);
    expect(option.steps[1]!.fragments).toEqual([{ fragment: 'critical', label: 'timeout' }]);
  });

  it('asks nothing for a critical without options, and first for a choice within it', () => {
    const plain = diagram([{ fragment: 'critical', messages: [message('only')] }]);
    const nested = diagram([
      { fragment: 'critical', messages: alt.messages, else: [{ messages: [message('no')] }] },
    ]);

    expect(walkSequenceDiagram(plain).choice).toBeUndefined();
    expect(walkSequenceDiagram(nested).choice?.fragment).toBe('alt');
  });
});
