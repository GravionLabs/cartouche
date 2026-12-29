import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import {
  type Fragment,
  layoutSequenceDiagram,
  type Message,
  parseSequenceDiagram,
  type SequenceDiagram,
  sequenceDiagramKind,
  type SequenceItem,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';

const message = (id: string, from: string, to: string, fields: Partial<Message> = {}): Message => ({
  id,
  from,
  to,
  kind: 'sync',
  ...fields,
});

const aDiagram = (
  messages: readonly SequenceItem[],
  fields: Partial<SequenceDiagram> = {},
): SequenceDiagram => ({
  ...sequenceDiagramKind.create('A'),
  participants: ['a', 'b', 'c'].map((id) => ({ id, name: id, kind: 'participant' })),
  messages,
  ...fields,
});

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const expectApart = (rects: readonly Rect[]) => {
  for (const [i, a] of rects.entries()) {
    for (const b of rects.slice(i + 1)) expect(overlap(a, b)).toBe(false);
  }
};

describe('layoutSequenceDiagram', () => {
  it('places every element of the sample inside the bounds', () => {
    const diagram = parseSequenceDiagram(sample);
    const { elements, bounds, lifelines, routes } = layoutSequenceDiagram(diagram);
    // 6 participants, 11 messages, 3 fragments, 2 notes.
    expect(elements.size).toBe(22);
    expect(lifelines.size).toBe(6);
    expect(routes.size).toBe(11);
    expect(bounds).toMatchObject({ x: 0, y: 0 });
    for (const rect of elements.values()) expect(contains(bounds, rect)).toBe(true);
  });

  it('puts participants from left to right and messages from top to bottom', () => {
    const { elements, lifelines, routes } = layoutSequenceDiagram(
      aDiagram([
        message('one', 'a', 'b', { text: 'a rather long text of a message'.repeat(2) }),
        message('two', 'c', 'a', { text: 'back' }),
      ]),
    );
    expectApart(['a', 'b', 'c', 'one', 'two'].map((id) => elements.get(id)!));
    expect(lifelines.get('a')!.x).toBeLessThan(lifelines.get('b')!.x);
    expect(lifelines.get('b')!.x).toBeLessThan(lifelines.get('c')!.x);
    expect(routes.get('one')![0]!.y).toBeLessThan(routes.get('two')![0]!.y);
    // The text fits between the lifelines.
    expect(elements.get('one')!.width).toBeGreaterThan(62 * 8);
    expect(routes.get('two')![0]!.x).toBeGreaterThan(routes.get('two')![1]!.x);
  });

  it('keeps messages to oneself apart from each other and from the next lifeline', () => {
    const { elements, lifelines, routes } = layoutSequenceDiagram(
      aDiagram(
        [
          message('one', 'a', 'a', { text: 'check everything twice', activate: true }),
          message('two', 'a', 'a', { text: 'and\nonce\nmore', activate: true }),
          message('three', 'a', 'b'),
        ],
        { notes: [{ on: ['a'], after: 'one', text: 'a long note about the first one' }] },
      ),
    );
    const rects = ['one', '@notes[0]', 'two', 'three'].map((id) => elements.get(id)!);
    expectApart(rects);
    for (const rect of rects.slice(0, 3)) {
      expect(rect.x + rect.width).toBeLessThan(lifelines.get('b')!.x);
    }
    expect(routes.get('one')).toHaveLength(4);
    // The nested activation is further right.
    expect(routes.get('two')![3]!.x).toBeGreaterThan(routes.get('one')![3]!.x);
  });

  it('puts nested fragments inside each other and siblings apart, with dividers', () => {
    const inner: Fragment = {
      fragment: 'loop',
      label: 'a very long condition that is wider than what the loop holds by far',
      messages: [message('m', 'b', 'b', { text: 'again' })],
    };
    const outer: Fragment = {
      fragment: 'alt',
      messages: [inner, { fragment: 'opt', messages: [] }],
      else: [{ label: 'else', messages: [message('n', 'a', 'c')] }, { messages: [] }],
    };
    const { elements, dividers } = layoutSequenceDiagram(
      aDiagram([outer, { fragment: 'break', messages: [] }]),
    );
    const [alt, loop, opt, brk, m, n] = [
      '@messages[0]',
      '@messages[0].messages[0]',
      '@messages[0].messages[1]',
      '@messages[1]',
      'm',
      'n',
    ].map((id) => elements.get(id)!);
    expect(contains(alt!, loop!)).toBe(true);
    expect(contains(alt!, opt!)).toBe(true);
    expect(contains(loop!, m!)).toBe(true);
    expect(contains(alt!, n!)).toBe(true);
    expectApart([loop!, opt!, n!]);
    expectApart([alt!, brk!]);
    const [first, second] = dividers.get('@messages[0]')!;
    expect(first).toBeGreaterThan(opt!.y + opt!.height);
    expect(first).toBeLessThan(n!.y);
    expect(second).toBeGreaterThan(n!.y + n!.height);
    expect(second).toBeLessThan(alt!.y + alt!.height);
  });

  it('activates the receiver until it replies', () => {
    const { activations, routes } = layoutSequenceDiagram(
      aDiagram([
        message('call', 'a', 'b', { activate: true }),
        message('reply', 'b', 'a', { kind: 'reply' }),
        message('open', 'a', 'c', { activate: true }),
        message('last', 'a', 'b'),
      ]),
    );
    const [b, c] = activations;
    expect(b!.participant).toBe('b');
    expect(b!.rect.y).toBe(routes.get('call')![0]!.y);
    expect(b!.rect.y + b!.rect.height).toBe(routes.get('reply')![0]!.y);
    expect(routes.get('call')![1]!.x).toBe(b!.rect.x);
    expect(c!.rect.y + c!.rect.height).toBeGreaterThan(routes.get('last')![0]!.y);
  });

  it('takes the branches of a fragment as alternatives for activations', () => {
    const replies = (inBoth: boolean) =>
      layoutSequenceDiagram(
        aDiagram([
          message('call', 'a', 'b', { activate: true }),
          {
            fragment: 'alt',
            messages: [message('yes', 'b', 'a', { kind: 'reply' })],
            else: [{ messages: [message('no', 'b', 'a', { kind: inBoth ? 'reply' : 'async' })] }],
          },
          message('later', 'a', 'c'),
        ]),
      );
    const bottomOf = (layout: ReturnType<typeof replies>) => {
      const { rect } = layout.activations[0]!;
      return rect.y + rect.height;
    };
    const both = replies(true);
    expect(both.activations).toHaveLength(1);
    expect(bottomOf(both)).toBe(both.routes.get('no')![0]!.y);
    const one = replies(false);
    expect(bottomOf(one)).toBeGreaterThan(one.routes.get('later')![0]!.y);
  });

  it('starts a created participant at its message and ends a destroyed one', () => {
    const { elements, lifelines, routes } = layoutSequenceDiagram(
      aDiagram([
        message('first', 'a', 'b'),
        message('make', 'a', 'c', { kind: 'create', text: 'new' }),
        message('end', 'a', 'c', { kind: 'destroy' }),
        message('after', 'a', 'b'),
      ]),
    );
    const c = elements.get('c')!;
    const arrow = routes.get('make')![1]!;
    expect(c.y + c.height / 2).toBe(arrow.y);
    expect(arrow.x).toBe(c.x);
    expect(lifelines.get('c')!.bottom).toBe(routes.get('end')![0]!.y);
    expect(lifelines.get('b')!.bottom).toBeGreaterThan(routes.get('after')![0]!.y);
    expectApart([c, elements.get('first')!, elements.get('make')!, elements.get('end')!]);
  });

  it.each(['participant', 'actor'] as const)(
    'starts the activation of a created %s below its head',
    (kind) => {
      const { activations, elements, lifelines, routes } = layoutSequenceDiagram(
        aDiagram(
          [
            message('make', 'a', 'b', { kind: 'create', activate: true }),
            message('done', 'b', 'a', { kind: 'reply' }),
          ],
          {
            participants: [
              { id: 'a', name: 'a', kind: 'participant' },
              { id: 'b', name: 'b', kind },
            ],
          },
        ),
      );
      expect(activations).toHaveLength(1);
      const { rect } = activations[0]!;
      expect(rect.y).toBe(lifelines.get('b')!.top);
      expect(rect.y + rect.height).toBe(routes.get('done')![0]!.y);
      expect(rect.height).toBeGreaterThan(0);
      expect(overlap(rect, elements.get('b')!)).toBe(false);
    },
  );

  const reply = (id: string) => message(id, 'b', 'a', { kind: 'reply' });
  const destroy = (id: string) => message(id, 'a', 'c', { kind: 'destroy' });

  /** Where the bar of the first activation ends after a call, and the layout. */
  const afterCall = (...items: SequenceItem[]) => {
    const layout = layoutSequenceDiagram(
      aDiagram([message('call', 'a', 'b', { activate: true }), ...items]),
    );
    const { rect } = layout.activations[0]!;
    const arrow = (id: string) => layout.routes.get(id)![0]!.y;
    return { bar: rect.y + rect.height, arrow, layout };
  };

  it.each(['opt', 'break'] as const)(
    'goes on with an activation past a reply in an `%s` without `else`',
    (fragment) => {
      const { bar, arrow } = afterCall(
        { fragment, messages: [reply('early')] },
        message('work', 'b', 'c'),
        reply('late'),
      );
      expect(bar).toBe(arrow('late'));
    },
  );

  it('goes on with an activation that only options of a `critical` end', () => {
    const { bar, arrow } = afterCall(
      {
        fragment: 'critical',
        messages: [message('work', 'b', 'c')],
        else: [{ messages: [reply('early')] }],
      },
      reply('late'),
    );
    expect(bar).toBe(arrow('late'));
  });

  it('lets an option of a `critical` reply to a call of its first branch', () => {
    const { activations, routes } = layoutSequenceDiagram(
      aDiagram([
        {
          fragment: 'critical',
          messages: [message('call', 'a', 'b', { activate: true })],
          else: [{ messages: [message('failed', 'b', 'a', { kind: 'reply' })] }],
        },
        message('done', 'b', 'a', { kind: 'reply' }),
      ]),
    );
    expect(activations).toHaveLength(1);
    expect(activations[0]!.rect.y + activations[0]!.rect.height).toBe(routes.get('done')![0]!.y);
  });

  it('ends an activation that any branch of a `par` ends', () => {
    const cases: [SequenceItem, string][] = [
      [message('other', 'a', 'c'), 'done'],
      // A fragment inside a later branch keeps what an earlier one has ended.
      [{ fragment: 'opt', messages: [message('other', 'a', 'c')] }, 'done'],
      [{ fragment: 'opt', messages: [reply('again')] }, 'again'],
    ];
    for (const [second, last] of cases) {
      const { bar, arrow } = afterCall(
        { fragment: 'par', messages: [reply('done')], else: [{ messages: [second] }] },
        message('later', 'a', 'c'),
      );
      expect(bar).toBe(arrow(last));
    }
  });

  it('ends a lifeline only if the participant is destroyed on every way that goes on', () => {
    const bottomOf = (...items: SequenceItem[]) => {
      const layout = layoutSequenceDiagram(aDiagram([...items, message('later', 'a', 'c')]));
      return {
        bottom: layout.lifelines.get('c')!.bottom,
        arrow: (id: string) => layout.routes.get(id)![0]!.y,
      };
    };
    const goesOn: SequenceItem[] = [
      { fragment: 'alt', messages: [destroy('end')], else: [{ messages: [] }] },
      { fragment: 'break', messages: [destroy('end')] },
      { fragment: 'opt', messages: [destroy('end')] },
    ];
    for (const fragment of goesOn) {
      const { bottom, arrow } = bottomOf(fragment);
      expect(bottom).toBeGreaterThan(arrow('later'));
    }
    const every = bottomOf({
      fragment: 'alt',
      messages: [destroy('first')],
      else: [{ messages: [destroy('second')] }],
    });
    expect(every.bottom).toBe(every.arrow('second'));
    const parallel = bottomOf({
      fragment: 'par',
      messages: [destroy('first')],
      else: [{ messages: [message('other', 'a', 'b')] }],
    });
    expect(parallel.bottom).toBe(parallel.arrow('first'));
  });

  it('gives what names something unknown no rectangle', () => {
    const known = aDiagram([message('m', 'a', 'b')]);
    const diagram = aDiagram(
      [message('x', 'a', 'gone'), message('m', 'a', 'b'), message('y', 'gone', 'b')],
      {
        notes: [
          { on: ['gone'], text: 'on nobody' },
          { on: ['a'], after: 'nothing', text: 'after nothing' },
          { on: ['a'], after: 'x', text: 'after a message that is not drawn' },
        ],
      },
    );
    const { elements, routes } = layoutSequenceDiagram(diagram);
    expect([...elements.keys()]).toEqual(['a', 'b', 'c', 'm', '@notes[2]']);
    expect([...routes.keys()]).toEqual(['m']);
    expect(layoutSequenceDiagram(aDiagram([message('x', 'a', 'gone'), ...known.messages]))).toEqual(
      layoutSequenceDiagram(known),
    );
  });

  it('gives whole pixels, the same for the same diagram', () => {
    const diagram = parseSequenceDiagram(sample);
    const layout = layoutSequenceDiagram(diagram);
    expect(layoutSequenceDiagram(parseSequenceDiagram(sample))).toEqual(layout);
    for (const rect of layout.elements.values()) {
      expect(Object.values(rect).every(Number.isInteger)).toBe(true);
    }
  });

  it('gives an empty diagram empty bounds', () => {
    expect(layoutSequenceDiagram(sequenceDiagramKind.create('A')).bounds).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it('is the layout of the kind', () => {
    const diagram = parseSequenceDiagram(sample);
    expect(sequenceDiagramKind.layout(diagram)).toEqual(layoutSequenceDiagram(diagram));
  });

  it('lays out 50 participants and 500 messages within 1 second', { timeout: 20_000 }, () => {
    const participants = Array.from({ length: 50 }, (_, i) => ({
      id: `p${i}`,
      name: `Participant ${i}`,
      kind: 'participant' as const,
    }));
    const messages = Array.from({ length: 500 }, (_, i) =>
      message(`m${i}`, `p${i % 50}`, `p${(i * 7) % 50}`, { text: `call ${i}`, activate: true }),
    );
    const fragments: SequenceItem[] = Array.from({ length: 50 }, (_, i) => ({
      fragment: 'alt',
      messages: messages.slice(i * 10, i * 10 + 5),
      else: [{ messages: messages.slice(i * 10 + 5, i * 10 + 10) }],
    }));
    const diagram = aDiagram(fragments, {
      participants,
      notes: messages.map(({ id, to }) => ({ on: [to], after: id, text: 'note' })),
    });
    const start = Date.now();
    const { elements } = layoutSequenceDiagram(diagram);
    const took = Date.now() - start;
    expect(elements.size).toBe(1100);
    expect(took).toBeLessThan(1000);
  });
});
