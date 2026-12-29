import { describe, expect, it } from 'vitest';
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  type Fragment,
  type FragmentKind,
  type Message,
  type MessageKind,
  parseSequenceDiagram,
  type SequenceDiagram,
  sequenceDiagramKind,
  type SequenceItem,
  validateSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

let next = 0;
const msg = (from: string, to: string, kind: MessageKind = 'async', id?: string): Message => ({
  id: id ?? `m${next++}`,
  from,
  to,
  kind,
});

const fragment = (
  kind: FragmentKind,
  messages: SequenceItem[],
  ...others: SequenceItem[][]
): Fragment => ({
  fragment: kind,
  messages,
  ...(others.length > 0 ? { else: others.map((list) => ({ messages: list })) } : {}),
});

const diagram = (parts: Partial<SequenceDiagram>): SequenceDiagram => ({
  ...sequenceDiagramKind.create('A'),
  participants: ['a', 'b', 'c'].map((id) => ({ id, name: id, kind: 'participant' })),
  ...parts,
});

/** What the tests compare: everything but the message. */
const found = (parts: Partial<SequenceDiagram>) =>
  validateSequenceDiagram(diagram(parts)).map(({ severity, code, elementId, path }) => ({
    severity,
    code,
    elementId,
    path: formatPath(path),
  }));

const codes = (...messages: SequenceItem[]) => found({ messages }).map(({ code }) => code);

describe('validateSequenceDiagram', () => {
  it('finds nothing in the sample', () => {
    expect(validateSequenceDiagram(parseSequenceDiagram(sample))).toEqual([]);
  });

  it('reports each end of a message that names no participant, and nothing else', () => {
    const messages = [msg('x', 'a', 'sync', 'in'), msg('a', 'y', 'reply', 'out')];
    expect(found({ messages })).toEqual([
      { severity: 'error', code: 'unknown-participant', elementId: 'in', path: 'messages[0].from' },
      { severity: 'error', code: 'unknown-participant', elementId: 'out', path: 'messages[1].to' },
    ]);
  });

  it('accepts messages between participants that exist, also to itself', () => {
    expect(codes(msg('a', 'b'), msg('a', 'a'))).toEqual([]);
  });

  it('reports a message to a destroyed participant', () => {
    const messages = [msg('a', 'b', 'destroy'), msg('a', 'b', 'async', 'late')];
    expect(found({ messages })).toEqual([
      {
        severity: 'error',
        code: 'destroyed-participant',
        elementId: 'late',
        path: 'messages[1].to',
      },
    ]);
  });

  it('accepts messages before the destroy and to others after it', () => {
    expect(codes(msg('a', 'b'), msg('a', 'b', 'destroy'), msg('a', 'c'))).toEqual([]);
  });

  it('reports a note on an unknown participant', () => {
    expect(found({ notes: [{ on: ['x'], text: 't' }] })).toEqual([
      {
        severity: 'error',
        code: 'unknown-participant',
        elementId: '@notes[0]',
        path: 'notes[0].on',
      },
    ]);
  });

  it('reports a note after something that is no message', () => {
    const notes = [
      { on: ['a'], after: 'x', text: 't' },
      { on: ['a'], after: 'a', text: 't' },
    ];
    expect(found({ notes })).toEqual([
      {
        severity: 'error',
        code: 'unknown-message',
        elementId: '@notes[0]',
        path: 'notes[0].after',
      },
      {
        severity: 'error',
        code: 'unknown-message',
        elementId: '@notes[1]',
        path: 'notes[1].after',
      },
    ]);
  });

  it('accepts notes after a nested message or before the first', () => {
    const messages = [fragment('alt', [], [fragment('opt', [msg('a', 'b', 'sync', 'deep')])])];
    const notes = [
      { on: ['a'], after: 'deep', text: 't' },
      { on: ['b'], text: 't' },
    ];
    expect(found({ messages, notes })).toEqual([]);
  });

  it('reports a reply without an earlier sync in the other direction', () => {
    const messages = [
      msg('a', 'b', 'async'),
      msg('b', 'a', 'sync'),
      msg('b', 'a', 'reply', 'r'),
      msg('a', 'b', 'sync'),
    ];
    expect(found({ messages })).toEqual([
      { severity: 'warning', code: 'reply-without-call', elementId: 'r', path: 'messages[2]' },
    ]);
  });

  it('accepts a reply to an earlier sync, also from inside a fragment', () => {
    expect(codes(msg('a', 'b', 'sync'), msg('b', 'a', 'reply'))).toEqual([]);
    expect(codes(fragment('opt', [msg('a', 'b', 'sync')]), msg('b', 'a', 'reply'))).toEqual([]);
    expect(codes(msg('a', 'b', 'sync'), fragment('loop', [msg('b', 'a', 'reply')]))).toEqual([]);
  });

  it('reports a fragment without any message, nested ones too', () => {
    const messages = [fragment('loop', []), fragment('alt', [fragment('opt', [])], [])];
    expect(found({ messages })).toEqual([
      { severity: 'info', code: 'empty-fragment', elementId: '@messages[0]', path: 'messages[0]' },
      {
        severity: 'info',
        code: 'empty-fragment',
        elementId: '@messages[1].messages[0]',
        path: 'messages[1].messages[0]',
      },
    ]);
  });

  it('accepts a fragment with a message in any branch', () => {
    expect(codes(fragment('alt', [], [msg('a', 'b')]))).toEqual([]);
  });

  it('reports the creation of a participant that already took part', () => {
    for (const first of [msg('a', 'b'), msg('b', 'a'), msg('a', 'b', 'create')]) {
      const messages = [first, msg('a', 'b', 'create', 'again')];
      expect(found({ messages })).toEqual([
        {
          severity: 'error',
          code: 'created-participant-exists',
          elementId: 'again',
          path: 'messages[1].to',
        },
      ]);
    }
  });

  it('accepts one creation before the participant takes part', () => {
    expect(codes(msg('a', 'c'), msg('a', 'b', 'create'), msg('a', 'b'))).toEqual([]);
  });

  it('looks into nested fragments and their further branches', () => {
    const messages = [fragment('loop', [fragment('alt', [], [msg('a', 'x', 'async', 'deep')])])];
    expect(found({ messages })).toMatchObject([
      { elementId: 'deep', path: 'messages[0].messages[0].else[0].messages[0].to' },
    ]);
  });

  it('checks the branches of an alt separately', () => {
    const create = () => msg('a', 'b', 'create');
    expect(codes(fragment('alt', [create()], [create()]))).toEqual([]);
    expect(codes(fragment('alt', [msg('a', 'b', 'destroy')], [msg('a', 'b')]))).toEqual([]);
    expect(codes(fragment('alt', [msg('a', 'b', 'sync')], [msg('b', 'a', 'reply')]))).toEqual([
      'reply-without-call',
    ]);
  });

  it('carries what any branch of an alt did to what follows', () => {
    const destroy = fragment('alt', [msg('a', 'c')], [msg('a', 'b', 'destroy')]);
    expect(codes(destroy, msg('a', 'b'))).toEqual(['destroyed-participant']);
  });

  it('runs the first branch of a critical before each of its options', () => {
    const call = fragment('critical', [msg('a', 'b', 'sync')], [msg('b', 'a', 'reply')]);
    expect(codes(call)).toEqual([]);
    const gone = fragment('critical', [msg('a', 'b', 'destroy')], [msg('a', 'b')]);
    expect(codes(gone)).toEqual(['destroyed-participant']);
    // The options exclude each other, and what follows may come after any of them.
    const options = fragment('critical', [], [msg('a', 'b', 'destroy')], [msg('a', 'b')]);
    expect(codes(options)).toEqual([]);
    expect(codes(options, msg('a', 'b'))).toEqual(['destroyed-participant']);
  });

  it('keeps what a break did away from what follows', () => {
    expect(codes(fragment('break', [msg('a', 'b', 'destroy')]), msg('a', 'b'))).toEqual([]);
    expect(codes(fragment('break', [msg('a', 'b', 'sync')]), msg('b', 'a', 'reply'))).toEqual([
      'reply-without-call',
    ]);
  });

  it('takes the branches of a par one after the other', () => {
    const create = () => msg('a', 'b', 'create');
    expect(codes(fragment('par', [create()], [create()]))).toEqual(['created-participant-exists']);
  });

  it('is what the kind validates with', () => {
    const model = diagram({ messages: [msg('a', 'x')] });
    expect(sequenceDiagramKind.validate(model)).toEqual(validateSequenceDiagram(model));
    expect(sequenceDiagramKind.validate(model)).toHaveLength(1);
  });
});
