// @vitest-environment jsdom
// Mermaid sanitizes labels with DOMPurify, which needs a document.
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  FRAGMENT_KINDS,
  isFragment,
  isMessage,
  isRef,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  parseSequenceDiagram,
  readSequenceDiagramMermaid,
  renderSequenceDiagramMermaid,
  type SequenceDiagram,
  sequenceDiagramKind,
  type SequenceItem,
  serializeSequenceDiagram,
  validateSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

const read = (...lines: string[]) =>
  readSequenceDiagramMermaid(['sequenceDiagram', ...lines].join('\n'), { name: 'shop' });

/** Reads text that Mermaid accepts too, into a diagram that can be saved and opened. */
async function readValid(...lines: string[]) {
  await mermaid.parse(['sequenceDiagram', ...lines].join('\n'));
  const result = read(...lines);
  expect(parseSequenceDiagram(serializeSequenceDiagram(result.model))).toEqual(result.model);
  return result;
}

function thrownBy(text: string): unknown {
  try {
    readSequenceDiagramMermaid(text);
  } catch (error) {
    return error;
  }
  return undefined;
}

const messagesOf = (model: SequenceDiagram) =>
  model.messages.map((m) =>
    isFragment(m)
      ? m.fragment
      : isRef(m)
        ? m.ref
        : [m.from, m.to, m.kind, m.text, m.activate ?? false],
  );

describe('readSequenceDiagramMermaid', () => {
  it('reads participants and actors with aliases and types', async () => {
    const { model, notes } = await readValid(
      'participant A as Alice Smith',
      'actor B',
      'participant C@{ "type": "database" } as Orders DB',
      'participant D@{ "type": "queue" }',
      'participant Long Name',
      'A->>Long Name: x',
    );
    expect(model.participants).toEqual([
      { id: 'A', name: 'Alice Smith', kind: 'participant' },
      { id: 'B', name: 'B', kind: 'actor' },
      { id: 'C', name: 'Orders DB', kind: 'database' },
      { id: 'D', name: 'D', kind: 'participant' },
      { id: 'Long Name', name: 'Long Name', kind: 'participant' },
    ]);
    expect(notes).toContain('Collections and queues are read as participants.');
  });

  it('adds a participant in the order of its first use', async () => {
    const { model } = await readValid('C->>A: 1', 'participant B', 'B->>C: 2', 'note over D: n');
    expect(model.participants.map((p) => p.name)).toEqual(['C', 'A', 'B', 'D']);
  });

  it.each([
    ['->>', 'sync', []],
    ['-->>', 'reply', []],
    ['-)', 'async', []],
    ['--)', 'reply', []],
    ['->', 'sync', ['Lines without an arrowhead are drawn with one.']],
    ['-->', 'reply', ['Lines without an arrowhead are drawn with one.']],
    ['-x', 'async', ['Crosses of lost messages are drawn as arrowheads.']],
    ['--x', 'reply', ['Crosses of lost messages are drawn as arrowheads.']],
    ['<<->>', 'sync', ['Arrows with two ends keep only one of them.']],
    ['<<-->>', 'reply', ['Arrows with two ends keep only one of them.']],
  ])('reads the arrow %s as %s', async (arrow, kind, left) => {
    const { model, notes } = await readValid(`A${arrow}B: hi`);
    expect(messagesOf(model)).toEqual([['A', 'B', kind, 'hi', false]]);
    expect(notes).toEqual(left);
  });

  const HALVES = ['-|\\', '-|/', '-\\\\', '-//'];
  const REVERSED = ['/|-', '\\|-', '//-', '\\\\-'];
  it.each([
    ...HALVES.map((a) => [a, 'async', 'A', 'B']),
    ...HALVES.map((a) => [`-${a}`, 'reply', 'A', 'B']),
    ...REVERSED.map((a) => [a, 'async', 'B', 'A']),
    ...REVERSED.map((a) => [`${a}-`, 'reply', 'B', 'A']),
  ])('reads the half arrow %s as %s from %s to %s', async (arrow, kind, from, to) => {
    const { model, notes } = await readValid(`A${arrow}B: hi`);
    expect(messagesOf(model)).toEqual([[from, to, kind, 'hi', false]]);
    expect(notes).toEqual(['Half arrowheads are drawn as whole ones.']);
  });

  it('reads names with hyphens, central connections and texts', async () => {
    const { model, notes } = await readValid(
      'web-app->>()API server: wrap: a<br/>b #59; c; API server-->>web-app:',
    );
    expect(messagesOf(model)).toEqual([
      ['web-app', 'API server', 'sync', 'a\nb ; c', false],
      ['API server', 'web-app', 'reply', undefined, false],
    ]);
    expect(notes).toEqual(['Central connections of arrows are left out.']);
  });

  it.each([
    [['A->>+B: go', 'B-->>-A: done']],
    [['A->>B: go', 'activate B', 'B-->>A: done', 'deactivate B']],
    [['A->>B: go', 'note over B: n', 'activate B', 'B-->>A: done']],
  ])('reads the activation in %j', async (lines) => {
    const { model, notes } = await readValid(...lines);
    expect(messagesOf(model)[0]).toEqual(['A', 'B', 'sync', 'go', true]);
    expect(notes).toEqual([]);
  });

  it('keeps silent about ends of activations at the end and before a destruction', async () => {
    const { notes } = await readValid(
      'A->>+B: 1',
      'A->>+C: 2',
      'deactivate C',
      'destroy C',
      'A->>C: 3',
      'deactivate B',
    );
    expect(notes).toEqual([]);
  });

  it('names activations it cannot keep', async () => {
    expect((await readValid('A->>B: 1', 'activate A')).notes).toEqual([
      'Activations that no message to their participant starts are left out.',
    ]);
    expect((await readValid('A->>+B: 1', 'deactivate B', 'A->>B: 2')).notes).toEqual([
      'An activation ends after the next reply of its participant; other ends are lost.',
    ]);
  });

  it('reads create and destroy', async () => {
    const { model, notes } = await readValid(
      'A->>B: 1',
      'create actor C as Carl',
      'A->>C: make',
      'destroy C',
      'B-)C: end',
    );
    expect(messagesOf(model).map((m) => m[2])).toEqual(['sync', 'create', 'destroy']);
    expect(model.participants[2]).toEqual({ id: 'C', name: 'Carl', kind: 'actor' });
    expect(validateSequenceDiagram(model)).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('names a destroyed sender', () => {
    const { model, notes } = read('destroy A', 'A->>B: bye');
    expect(messagesOf(model)[0]?.[2]).toBe('sync');
    expect(notes).toEqual([
      'A create or destroy without a message to its participant is left out.',
    ]);
  });

  it('reads all fragments with their branches', async () => {
    const { model, notes } = await readValid(
      'alt yes',
      'A->>B: 1',
      'else no',
      'else',
      'end',
      'opt',
      'end',
      'loop each',
      'end',
      'par one',
      'and two',
      'end',
      'break out',
      'end',
      'critical c',
      'option d',
      'A->>B: 2',
      'end',
    );
    expect(model.messages).toMatchObject([
      { fragment: 'alt', label: 'yes', else: [{ label: 'no', messages: [] }, { messages: [] }] },
      { fragment: 'opt' },
      { fragment: 'loop', label: 'each' },
      { fragment: 'par', label: 'one', else: [{ label: 'two' }] },
      { fragment: 'break', label: 'out' },
      { fragment: 'critical', label: 'c', else: [{ label: 'd', messages: [{ text: '2' }] }] },
    ]);
    expect(notes).toEqual([]);
  });

  it('nests as deep as the file allows, and no deeper', () => {
    const nested = (levels: number) => [
      ...Array<string>(levels).fill('loop'),
      'A->>B: x',
      ...Array<string>(levels).fill('end'),
    ];
    const { model } = read(...nested(48));
    expect(parseSequenceDiagram(serializeSequenceDiagram(model))).toEqual(model);
    expect(() => read(...nested(49))).toThrow('nested too deeply');
    expect(() => read(...Array<string>(100_000).fill('alt'))).toThrow(DiagramFormatError);

    const branched = (levels: number) => [
      ...Array<string[]>(levels).fill(['alt', 'else']).flat(),
      'A->>B: x',
      ...Array<string>(levels).fill('end'),
    ];
    const deep = read(...branched(24)).model;
    expect(parseSequenceDiagram(serializeSequenceDiagram(deep))).toEqual(deep);
    expect(() => read(...branched(25))).toThrow('nested too deeply');
  });

  it('names what has no place, once per kind of thing, and keeps the content', async () => {
    const { model, notes } = await readValid(
      'box rgb(0,0,0) Shop',
      'participant A',
      'participant B',
      'end',
      'rect rgb(200, 220, 255)',
      'A->>B: in',
      'end',
      'link A: Dashboard @ https://example.com/a#b',
      'links B: {"x": "https://example.com"}',
      'note over A,B: both',
      'note left of A: left',
      'note right of B: right',
      'note over A: over',
    );
    expect(model.groups).toEqual([
      { id: 'Shop', name: 'Shop', color: '#000000', participants: ['A', 'B'] },
    ]);
    expect(model.messages).toHaveLength(1);
    expect(model.notes).toEqual([
      { on: ['A', 'B'], after: 'm1', text: 'both' },
      { on: ['A'], after: 'm1', text: 'left' },
      { on: ['B'], after: 'm1', text: 'right' },
      { on: ['A'], after: 'm1', text: 'over' },
    ]);
    expect(notes).toEqual([
      'Coloured backgrounds (rect) are left out.',
      'Links and other details of participants are left out.',
      'Notes left or right of a participant are read as notes on it.',
    ]);
  });

  it('takes the title, the description, comments, settings and several statements on a line', () => {
    const { model, notes } = readSequenceDiagramMermaid(
      '---\ntitle: "Shop"\n---\n%%{init: {\n "theme": "dark" }}%%\nsequenceDiagram; A->>B: 1; # c\n accDescr {\n  Two\n  lines\n }\n %% c\n A->>B: 2 # c',
    );
    expect(model).toMatchObject({ name: 'Shop', description: 'Two\nlines' });
    expect(model.messages).toHaveLength(2);
    expect(notes).toEqual(['Settings of Mermaid are left out.']);
    expect(read('title My talk').model.name).toBe('My talk');
    expect(read('title: My talk').model.name).toBe('My talk');
    expect(read().model.name).toBe('shop');
  });

  it.each([
    ['gantt', 1, 1],
    ['', 1, 1],
    ['sequenceDiagram\n  A->B', 2, 7],
    ['sequenceDiagram\n  nonsense', 2, 3],
    ['sequenceDiagram\n  ->>B: x', 2, 3],
    ['sequenceDiagram\n  A->>: x', 2, 7],
    ['sequenceDiagram\n  end', 2, 3],
    ['sequenceDiagram\n  loop\n  else\n  end', 3, 3],
    ['sequenceDiagram\n  alt\n  A->>B: x', 3, 11],
    ['sequenceDiagram\n  note over A', 2, 14],
    ['sequenceDiagram\n  note on A: x', 2, 8],
    ['sequenceDiagram\n  note over A:', 2, 14],
    ['sequenceDiagram\n  create A', 2, 10],
    ['sequenceDiagram\n  participant A@{ "type": "x"', 2, 16],
    ['sequenceDiagram\n  A->>B: 1; end', 2, 13],
  ])('names line and column of the error in %j', (input, line, column) => {
    const error = thrownBy(input);
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect((error as DiagramFormatError).range).toMatchObject({ line, column });
  });

  const PIECES = `sequenceDiagram|participant |actor | as |create |destroy |note over |alt |else|end
|loop |box|rect |activate |deactivate |title|A|B|__proto__|constructor|->>|-->>|-)|+|-|:|;|#|#59;
|@{|}|"type": "actor"|,| |%%|%%{|}%%|---|accDescr {|()`
    .split('|')
    .map((piece) => piece.replace(/^\n|\n$/g, ''))
    .concat('\n');
  it('ends with a diagram that can be saved or with a DiagramFormatError', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(fc.constantFrom(...PIECES), fc.string({ maxLength: 3 })), {
          maxLength: 40,
        }),
        (pieces) => {
          const input = `sequenceDiagram\n${pieces.join('')}`;
          const error = thrownBy(input);
          expect([undefined, DiagramFormatError]).toContain(
            (error as object | undefined)?.constructor,
          );
          // What is read can be saved and opened again.
          const model = error ? undefined : readSequenceDiagramMermaid(input).model;
          const again = model && parseSequenceDiagram(serializeSequenceDiagram(model));
          expect(again).toEqual(model);
        },
      ),
      { numRuns: 3000 },
    );
  });

  it.each([
    ['A->>B: ', 'x;'],
    ['', 'A->>B: 1;'],
    ['', '-'],
    ['participant A', ' '],
    ['participant A@{', ' "'],
    ['', '#a'],
    ['', '%%{ '],
  ])('reads a long line of %j and %j in linear time', (start, piece) => {
    const before = Date.now();
    const error = thrownBy(`sequenceDiagram\n${start}${piece.repeat(100_000)}`);
    expect(Date.now() - before).toBeLessThan(5000);
    // Each either reads or is refused with a position.
    expect([undefined, DiagramFormatError]).toContain((error as object | undefined)?.constructor);
  });

  it('is the importer of the kind', async () => {
    const [importer] = sequenceDiagramKind.importers!;
    expect(importer?.filePatterns).toEqual(['*.mmd', '*.mermaid']);
    const file = { name: 'a.mmd', content: '%% c\n---\ntitle: T\n---\nsequenceDiagram' };
    expect(importer?.accepts?.([{ name: 'a.mmd', content: 'sequenceDiagram' }])).toBe(true);
    expect(importer?.accepts?.([{ name: 'a.mmd', content: 'classDiagram' }])).toBe(false);
    expect(importer?.accepts?.([{ name: 'a.mmd', content: '---\n' }])).toBe(false);
    expect((await importer!.import([{ ...file, content: 'sequenceDiagram' }])).model.name).toBe(
      'a',
    );
  });

  it('reads the sample as it was written', () => {
    const original = parseSequenceDiagram(sample);
    const { model, notes } = readSequenceDiagramMermaid(renderSequenceDiagramMermaid(original));
    expect(notes).toEqual([]);
    // The text cannot keep the place of a created participant: it comes after the others.
    const order = original.participants.find((p) => p.name === 'Order')!;
    const participants = [...original.participants.filter((p) => p !== order), order];
    expect(withoutIds(model)).toEqual(withoutIds({ ...original, participants }));
  });
});

/** The diagram with participants and messages named by their places. */
function withoutIds(diagram: SequenceDiagram): SequenceDiagram {
  const participants = new Map(diagram.participants.map((p, i) => [p.id, `p${i}`]));
  const messages = new Map<string, string>();
  const items = (list: readonly SequenceItem[]): SequenceItem[] =>
    list.map((item) => {
      if (isMessage(item)) {
        const id = `m${messages.size}`;
        messages.set(item.id, id);
        return {
          ...item,
          id,
          from: participants.get(item.from)!,
          to: participants.get(item.to)!,
        };
      }
      if (!isFragment(item)) return item;
      const first = items(item.messages);
      const further = item.else?.map((b) => ({ ...b, messages: items(b.messages) }));
      return { ...item, messages: first, ...(further && { else: further }) };
    });
  const walked = items(diagram.messages);
  return {
    ...diagram,
    participants: diagram.participants.map((p) => ({ ...p, id: participants.get(p.id)! })),
    messages: walked,
    ...(diagram.notes && {
      notes: diagram.notes.map((n) => ({
        ...n,
        on: n.on.map((id) => participants.get(id)!),
        ...(n.after !== undefined && { after: messages.get(n.after)! }),
      })),
    }),
  };
}

/** Text as Mermaid can hold it: on one line, without space around it. */
const value = fc
  .oneof(
    nonEmpty,
    fc.constantFrom('a "b" <c> #35; ;d; *e* %% {g} (h) : i', 'wrap: x', '<br/>', 'end', 'a->>b'),
  )
  .map((v) => v.replace(/\s+/g, ' ').trim())
  .filter((v) => v !== '');

/** What is to be drawn, before it is made a diagram the writer can express. */
interface Seed {
  readonly from: number;
  readonly to: number;
  readonly kind: (typeof MESSAGE_KINDS)[number];
  readonly text?: string;
  readonly activate?: boolean;
  readonly note?: { readonly on: number; readonly text: string };
}
type Tree =
  | Seed
  | {
      readonly fragment: (typeof FRAGMENT_KINDS)[number];
      readonly label?: string;
      readonly branches: readonly { readonly label?: string; readonly items: readonly Tree[] }[];
    };

const index = fc.nat(5);
const seed: fc.Arbitrary<Seed> = record(
  {
    from: index,
    to: index,
    kind: fc.constantFrom(...MESSAGE_KINDS),
    text: value,
    activate: fc.constant(true),
    note: fc.record({ on: index, text: value }),
  },
  ['from', 'to', 'kind'],
);
const trees = (levels: number): fc.Arbitrary<Tree[]> =>
  levels === 0
    ? fc.array(seed, { maxLength: 2 })
    : fc.array(
        fc.oneof(
          { weight: 2, arbitrary: seed },
          {
            weight: 1,
            arbitrary: record(
              {
                fragment: fc.constantFrom(...FRAGMENT_KINDS),
                label: value,
                branches: fc.array(record({ label: value, items: trees(levels - 1) }, ['items']), {
                  minLength: 1,
                  maxLength: 3,
                }),
              },
              ['fragment', 'branches'],
            ),
          },
        ),
        { maxLength: 4 },
      );

/**
 * A diagram in the normal form of the writer: a participant is created only before it takes part and
 * comes after the others in the order of creation, it is destroyed once and not activated then, and
 * only `alt`, `par` and `critical` have further branches.
 */
const diagrams: fc.Arbitrary<SequenceDiagram> = record(
  {
    name: value,
    description: value,
    participants: fc.array(
      fc.record({ name: value, kind: fc.constantFrom(...PARTICIPANT_KINDS) }),
      { minLength: 1, maxLength: 4 },
    ),
    first: fc.option(fc.record({ on: index, text: value }), { nil: undefined }),
    tree: trees(3),
  },
  ['name', 'participants', 'tree'],
).map(({ name, description, participants, first, tree }) => {
  const ids = participants.map((_, i) => `p${i}`);
  const of = (n: number) => ids[n % ids.length]!;
  const seen = new Set<string>();
  const created: string[] = [];
  const destroyed = new Set<string>();
  const notes: { on: string[]; after?: string; text: string }[] = [];
  let count = 0;
  if (first) {
    notes.push({ on: [of(first.on)], text: first.text });
    seen.add(of(first.on));
  }
  const items = (list: readonly Tree[]): SequenceItem[] =>
    list.map((item) => {
      if ('fragment' in item) {
        const [head, ...further] = item.branches;
        const messages = items(head!.items);
        const separate = ['alt', 'par', 'critical'].includes(item.fragment);
        const branches = separate
          ? further.map((b) => ({
              ...(b.label && { label: b.label }),
              messages: items(b.items),
            }))
          : [];
        return {
          fragment: item.fragment,
          ...(item.label && { label: item.label }),
          messages,
          ...(branches.length > 0 && { else: branches }),
        };
      }
      const from = of(item.from);
      const to = of(item.to);
      let { kind } = item;
      if (kind === 'create' && (from === to || seen.has(to))) kind = 'sync';
      if (kind === 'destroy' && destroyed.has(to)) kind = 'async';
      if (kind === 'create') created.push(to);
      if (kind === 'destroy') destroyed.add(to);
      seen.add(from).add(to);
      const id = `m${count++}`;
      if (item.note) {
        notes.push({ on: [of(item.note.on)], after: id, text: item.note.text });
        seen.add(of(item.note.on));
      }
      return {
        id,
        from,
        to,
        ...(item.text && { text: item.text }),
        kind,
        ...(item.activate && !destroyed.has(to) && { activate: true }),
      };
    });
  const messages = items(tree);
  const order = [...ids.filter((id) => !created.includes(id)), ...created];
  return {
    ...sequenceDiagramKind.create(name),
    ...(description && { description }),
    participants: order.map((id) => ({ id, ...participants[ids.indexOf(id)]! })),
    messages,
    ...(notes.length > 0 && { notes }),
  };
});

describe('Mermaid sequence diagrams, property-based', () => {
  it('reads what was written as the same diagram, apart from ids', () => {
    fc.assert(
      fc.property(diagrams, (diagram) => {
        const text = renderSequenceDiagramMermaid(diagram);
        const { model, notes } = readSequenceDiagramMermaid(text);
        expect(notes).toEqual([]);
        expect(withoutIds(model)).toEqual(withoutIds(diagram));
      }),
      RUNS,
    );
  });
});
