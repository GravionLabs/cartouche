import { layoutSequenceDiagram, parseSequenceDiagram } from '@gravionlabs/cartouche-uml';
import { dropNodes, notePlace, removeElements, wrapSelection } from './edits';
import { SAMPLE } from './testing';

const diagram = parseSequenceDiagram(SAMPLE);
const layout = layoutSequenceDiagram(diagram);

/** A drop of the node `id` by `dx` and `dy` from where the layout has it. */
const drop = (id: string, dx: number, dy: number) => {
  const { x, y } = layout.elements.get(id)!;
  return { id, position: { x: x + dx, y: y + dy } };
};
const arrowY = (id: string) => layout.routes.get(id)![0]!.y;
/** The drop that puts the arrow of `id` at the height `y`. */
const to = (id: string, y: number) => drop(id, 0, y - arrowY(id));
const center = (id: string) => {
  const box = layout.elements.get(id)!;
  return box.x + box.width / 2;
};

const ids = (items: typeof diagram.messages): unknown[] =>
  items.map((item) =>
    'fragment' in item
      ? [ids(item.messages), ...(item.else ?? []).map((b) => ids(b.messages))]
      : item.id,
  );

describe('dropNodes', () => {
  it('orders participants by where they were dropped', () => {
    const next = dropNodes(diagram, [drop('a', center('b') - center('a') + 5, 40)]);

    expect(next.participants.map((p) => p.id)).toEqual(['b', 'a', 'c']);
    expect(next.messages).toBe(diagram.messages);
  });

  it('keeps the participants of a group beside each other', () => {
    const grouped = {
      ...diagram,
      groups: [{ id: 'g', name: 'G', participants: ['a', 'b'] }],
    };
    const groupsAfter = (...drops: Parameters<typeof dropNodes>[1]) =>
      dropNodes(grouped, drops).groups?.map(({ participants }) => participants);
    const { elements } = layoutSequenceDiagram(grouped);
    const past = (id: string, other: string) => {
      const [box, target] = [elements.get(id)!, elements.get(other)!];
      const x = target.x + target.width / 2 - box.width / 2 + 5;
      return { id, position: { x, y: box.y } };
    };

    // `b` passes `c`; dragging `a` past both does not pull `c` in.
    expect(groupsAfter(past('b', 'c'))).toEqual([['a']]);
    expect(groupsAfter(past('a', 'c'))).toEqual([['b']]);
    expect(groupsAfter(past('c', 'a'))).toEqual([['a', 'b', 'c']]);
    expect(groupsAfter(past('a', 'c'), past('b', 'c'))).toEqual([['a', 'b']]);
  });

  it('keeps the diagram when nothing passes anything', () => {
    expect(dropNodes(diagram, [drop('a', 20, 300)])).toBe(diagram);
    expect(dropNodes(diagram, [drop('first', 80, 2)])).toBe(diagram);
    expect(dropNodes(diagram, [drop('first', 80, 0)])).toBe(diagram);
  });

  it('moves a message up and down', () => {
    expect(ids(dropNodes(diagram, [to('second', arrowY('first') - 5)]).messages)).toEqual([
      'second',
      'first',
      [['inside'], ['other']],
      'last',
    ]);
    expect(ids(dropNodes(diagram, [to('first', arrowY('second') + 5)]).messages)).toEqual([
      'second',
      'first',
      [['inside'], ['other']],
      'last',
    ]);
    expect(ids(dropNodes(diagram, [to('first', arrowY('last') + 30)]).messages)).toEqual([
      'second',
      [['inside'], ['other']],
      'last',
      'first',
    ]);
  });

  it('puts a message into the branch of the frame it is dropped in', () => {
    expect(ids(dropNodes(diagram, [to('first', arrowY('inside') + 5)]).messages)).toEqual([
      'second',
      [['inside', 'first'], ['other']],
      'last',
    ]);
    expect(ids(dropNodes(diagram, [to('last', arrowY('other') - 5)]).messages)).toEqual([
      'first',
      'second',
      [['inside'], ['last', 'other']],
    ]);
  });

  it('drops several messages into a frame below them', () => {
    const y = arrowY('inside');
    const next = dropNodes(diagram, [to('second', y + 6), to('first', y + 5)]);

    expect(ids(next.messages)).toEqual([[['inside', 'first', 'second'], ['other']], 'last']);
  });

  it('keeps the order of several messages that move up past others', () => {
    const y = arrowY('first');
    const next = dropNodes(diagram, [to('second', y - 10), to('last', y - 5)]);

    expect(ids(next.messages)).toEqual(['second', 'last', 'first', [['inside'], ['other']]]);
  });

  it('stores no coordinate', () => {
    const next = dropNodes(diagram, [to('second', arrowY('first') - 5), drop('a', 900, 70)]);

    expect(JSON.stringify(next)).not.toMatch(/"(x|y|position)"/);
  });
});

describe('removeElements', () => {
  it('removes participants with their messages, and messages', () => {
    const next = removeElements(diagram, ['c', 'first']);

    expect(next.participants.map((p) => p.id)).toEqual(['a', 'b']);
    expect(ids(next.messages)).toEqual(['second', [['inside'], []]]);
  });

  it('keeps the diagram for ids it does not have', () => {
    expect(removeElements(diagram, ['nothing'])).toBe(diagram);
  });
});

describe('frames and notes', () => {
  const noted = {
    ...diagram,
    notes: [
      { on: ['a'], text: 'one' },
      { on: ['b'], after: 'inside', text: 'two' },
    ],
  };

  it('dissolves nested frames and removes notes of one selection', () => {
    const wrapped = wrapSelection(noted, ['inside'], 'opt');
    if (!('diagram' in wrapped)) throw new Error(wrapped.refusal);
    const next = removeElements(wrapped.diagram, [
      '@messages[2]',
      wrapped.id,
      '@notes[0]',
      '@notes[1]',
    ]);

    expect(ids(next.messages)).toEqual(['first', 'second', 'inside', 'other', 'last']);
    expect(next.notes).toBeUndefined();
  });

  it('wraps a selected frame with what it holds', () => {
    const wrapped = wrapSelection(diagram, ['second', '@messages[2]', 'inside'], 'loop');
    if (!('diagram' in wrapped)) throw new Error(wrapped.refusal);

    expect(wrapped.id).toBe('@messages[1]');
    expect(ids(wrapped.diagram.messages)).toEqual([
      'first',
      [['second', [['inside'], ['other']]]],
      'last',
    ]);
  });

  it('refuses messages of two branches', () => {
    expect(wrapSelection(diagram, ['inside', 'other'], 'alt')).toHaveProperty('refusal');
    expect(wrapSelection(diagram, ['a'], 'alt')).toHaveProperty('refusal');
  });

  it('has a place for a note only for one participant, one message or both', () => {
    expect(notePlace(diagram, ['a', 'b'])).toBeUndefined();
    expect(notePlace(diagram, ['first', 'last'])).toBeUndefined();
    expect(notePlace(diagram, ['@messages[2]'])).toBeUndefined();
    expect(notePlace(diagram, [])).toBeUndefined();
  });
});
