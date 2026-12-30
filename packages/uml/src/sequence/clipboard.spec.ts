import { describe, expect, it } from 'vitest';
import {
  copySequenceElements,
  cutSequenceElements,
  pasteSequenceElements,
  selectedSequenceItems,
} from './clipboard';
import { messageIds, type SequenceDiagram } from './model';
import { parseSequenceDiagram } from './parse';
import { serializeSequenceDiagram } from './serialize';

const diagram = parseSequenceDiagram(`kind: sequence-diagram
version: 1
name: Sample
participants:
  - { id: a, name: Alice, kind: actor }
  - { id: b, name: Bob, kind: participant }
  - { id: c, name: Carl, kind: database }
messages:
  - { id: first, from: a, to: b, text: hello, kind: sync }
  - fragment: alt
    label: 'yes'
    messages:
      - { id: inside, from: b, to: a, text: ok, kind: reply }
    else:
      - label: 'no'
        messages:
          - { id: other, from: b, to: c, text: store, kind: sync }
  - { id: last, from: c, to: a, text: gone, kind: destroy }
notes:
  - { on: a, text: before all }
  - { on: b, after: first, text: greeted }
  - { on: c, after: other, text: stored }
`);
const FRAME = '@messages[1]';

const empty = (participants = '[]'): SequenceDiagram =>
  parseSequenceDiagram(
    `kind: sequence-diagram\nversion: 1\nname: Empty\nparticipants: ${participants}\nmessages: []\n`,
  );

/** Each message as `id from>to`, a fragment as its messages in brackets. */
const shape = (items: SequenceDiagram['messages']): string =>
  items
    .map((item) =>
      'fragment' in item
        ? `[${shape(item.messages)}|${(item.else ?? []).map((b) => shape(b.messages)).join('|')}]`
        : 'ref' in item
          ? `${item.id} ${item.over.join('+')}`
          : `${item.id} ${item.from}>${item.to}`,
    )
    .join(', ');

const ids = (d: SequenceDiagram) => [...d.participants.map((p) => p.id), ...messageIds(d.messages)];

describe('selectedSequenceItems', () => {
  it('leaves out what a selected fragment holds', () => {
    const chosen = selectedSequenceItems(diagram, ['last', 'inside', FRAME, 'a']);
    expect(chosen.map((c) => c.elementId)).toEqual([FRAME, 'last']);
  });
});

describe('copySequenceElements', () => {
  it('takes messages in the order of the file, with their notes and participants', () => {
    const copy = copySequenceElements(diagram, ['other', 'first'])!;

    expect(messageIds(copy.messages)).toEqual(['first', 'other']);
    expect(copy.participants.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(copy.notes?.map((n) => n.text)).toEqual(['greeted', 'stored']);
    expect(parseSequenceDiagram(serializeSequenceDiagram(copy))).toEqual(copy);
  });

  it('takes a whole fragment', () => {
    const copy = copySequenceElements(diagram, [FRAME])!;

    expect(shape(copy.messages)).toBe('[inside b>a|other b>c]');
    expect(copy.notes?.map((n) => n.text)).toEqual(['stored']);
  });

  it('takes a participant alone without messages or notes', () => {
    const copy = copySequenceElements(diagram, ['b'])!;

    expect(copy.participants.map((p) => p.id)).toEqual(['b']);
    expect(copy.messages).toEqual([]);
    expect(copy.notes).toBeUndefined();
  });

  it('has nothing to take without messages, fragments or participants', () => {
    expect(copySequenceElements(diagram, [])).toBeUndefined();
    expect(copySequenceElements(diagram, ['@notes[1]', 'unknown'])).toBeUndefined();
  });
});

describe('cutSequenceElements', () => {
  it('removes messages with their notes, and whole fragments', () => {
    const next = cutSequenceElements(diagram, [FRAME, 'first']);

    expect(messageIds(next.messages)).toEqual(['last']);
    expect(next.notes?.map((n) => n.text)).toEqual(['before all']);
    expect(next.participants).toBe(diagram.participants);
  });

  it('removes a selected participant', () => {
    const next = cutSequenceElements(diagram, ['c']);

    expect(next.participants.map((p) => p.id)).toEqual(['a', 'b']);
    expect(messageIds(next.messages)).toEqual(['first', 'inside']);
  });

  it('changes nothing without something to copy', () => {
    expect(cutSequenceElements(diagram, ['@notes[1]'])).toBe(diagram);
  });
});

describe('pasteSequenceElements', () => {
  const copyOf = (...selected: string[]) => copySequenceElements(diagram, selected)!;
  const top = (d: SequenceDiagram) =>
    d.messages.map((item) => ('fragment' in item ? item.fragment : item.id));
  const unique = (d: SequenceDiagram) => expect(new Set(ids(d)).size).toBe(ids(d).length);

  it('puts the copies at the end under new ids, with their notes', () => {
    const { diagram: next, ids: added } = pasteSequenceElements(diagram, copyOf('first'));

    expect(top(next)).toEqual(['first', 'alt', 'last', 'message-1']);
    expect(next.messages.at(-1)).toMatchObject({ from: 'a', to: 'b', text: 'hello' });
    expect(next.participants).toBe(diagram.participants);
    expect(next.notes?.at(-1)).toEqual({ on: ['b'], after: 'message-1', text: 'greeted' });
    expect(added).toEqual(['message-1', '@notes[3]']);
    unique(next);
  });

  it('puts them behind the last selected element', () => {
    const copy = copyOf('first', 'last');

    const behind = (...selected: string[]) =>
      top(pasteSequenceElements(diagram, copy, selected).diagram);
    expect(behind('first')).toEqual(['first', 'message-1', 'message-2', 'alt', 'last']);
    expect(behind('first', FRAME, 'inside')).toEqual([
      'first',
      'alt',
      'message-1',
      'message-2',
      'last',
    ]);
    expect(behind('b')).toEqual(['first', 'alt', 'last', 'message-1', 'message-2']);
    expect(behind('@notes[1]')).toEqual(['first', 'message-1', 'message-2', 'alt', 'last']);
    expect(behind('@notes[0]')).toEqual(['message-1', 'message-2', 'first', 'alt', 'last']);
  });

  it('puts them into the branch of the selected message', () => {
    const { diagram: next } = pasteSequenceElements(diagram, copyOf('first'), ['other']);

    expect(shape(next.messages)).toContain('[inside b>a|other b>c, message-1 a>b]');
  });

  it('gives a pasted fragment and all it holds new ids, and names what was added', () => {
    const { diagram: next, ids: added } = pasteSequenceElements(diagram, copyOf(FRAME), [FRAME]);

    expect(shape(next.messages)).toContain('[message-1 b>a|message-2 b>c]');
    expect(added).toEqual(['@messages[2]', 'message-1', 'message-2', '@notes[3]']);
    unique(next);
  });

  it('matches participants by id before name, and adds missing ones at the right', () => {
    const target = empty(`
  - { id: x, name: Carl, kind: participant }
  - { id: a, name: Anna, kind: actor }
  - { id: y, name: Alice, kind: actor }`);

    const { diagram: next, ids: added } = pasteSequenceElements(target, copyOf('first', 'other'));

    // Alice has the id of Anna, Carl the name of x, Bob is missing.
    expect(next.participants.map((p) => p.id)).toEqual(['x', 'a', 'y', 'participant-1']);
    expect(next.participants.at(-1)).toMatchObject({ name: 'Bob', kind: 'participant' });
    expect(shape(next.messages)).toBe('message-1 a>participant-1, message-2 participant-1>x');
    expect(added).toContain('participant-1');
  });

  it('does not let two participants stand for one', () => {
    const target = empty(`\n  - { id: a, name: Bob, kind: actor }`);

    const { diagram: next } = pasteSequenceElements(target, copyOf('first'));

    expect(next.participants.map((p) => p.name)).toEqual(['Bob', 'Bob']);
    expect(shape(next.messages)).toBe('message-1 a>participant-1');
  });

  it('adds a copy of a participant that is pasted alone', () => {
    const { diagram: next, ids: added } = pasteSequenceElements(diagram, copyOf('a'), ['a']);

    expect(next.participants.map((p) => p.name)).toEqual(['Alice', 'Bob', 'Carl', 'Alice']);
    expect(next.messages).toBe(diagram.messages);
    expect(added).toEqual(['participant-1']);
  });

  it('gives no new element an id the copy only refers to', () => {
    const copy = parseSequenceDiagram(
      'kind: sequence-diagram\nversion: 1\nname: x\nmessages:\n' +
        '  - { id: m, from: participant-1, to: message-1, kind: sync }\n',
    );

    const { diagram: next } = pasteSequenceElements(empty(), copy);

    expect(shape(next.messages)).toBe('message-2 participant-1>message-1');
  });

  it('changes nothing for an empty copy', () => {
    expect(pasteSequenceElements(diagram, empty()).diagram).toBe(diagram);
  });

  it('says the new id of what was added, not of a participant that was there', () => {
    const grouped: SequenceDiagram = {
      ...diagram,
      groups: [{ id: 'g', name: 'G', participants: ['b', 'c'] }],
    };

    const within = pasteSequenceElements(grouped, copySequenceElements(grouped, ['first'])!);
    expect([...within.idOf]).toEqual([['first', 'message-1']]);
    const into = pasteSequenceElements(empty(), copySequenceElements(grouped, ['first'])!);
    expect([...into.idOf]).toEqual([
      ['a', 'participant-1'],
      ['b', 'participant-2'],
      ['g', 'group-1'],
      ['first', 'message-1'],
    ]);
  });
});
