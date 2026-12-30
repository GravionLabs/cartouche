// @vitest-environment jsdom
// Mermaid, which checks the inputs, sanitizes labels with DOMPurify, which needs a document.
import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import {
  parseStateDiagram,
  readStateDiagramMermaid,
  renderStateDiagramMermaid,
  serializeStateDiagram,
  type State,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { RUNS, text as awkward } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const read = (...lines: string[]) =>
  readStateDiagramMermaid(['stateDiagram-v2', ...lines].join('\n'), {
    name: 'order',
  }).model;
/** The same, after Mermaid has taken the input as its own. */
const readValid = async (...lines: string[]) => {
  await mermaid.parse(['stateDiagram-v2', ...lines].join('\n'));
  return read(...lines);
};

/** What reading throws; nothing when it gives a model. */
function thrownBy(input: string): unknown {
  try {
    readStateDiagramMermaid(input);
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('readStateDiagramMermaid', () => {
  it('reads states, their texts, states in states, start, end, transitions and direction', async () => {
    const model = await readValid(
      '  direction LR',
      '  %% a comment',
      '  [*] --> Still',
      '  Still : Standing still',
      '  Still : It does not move.',
      '  Still : entry / stop engine',
      '  Still : do / wait',
      '  Still : exit / start engine',
      '  state "On the way" as Moving {',
      '    [*] --> Slow',
      '    Slow --> Fast : push [fuel is left] / count',
      '    Fast --> [*]',
      '    state Deep {',
      '      Deeper',
      '    }',
      '  }',
      '  Still --> Moving : go',
      '  Moving --> [*]',
    );

    expect(model).toStrictEqual({
      kind: 'state-diagram',
      version: 1,
      name: 'order',
      direction: 'left-right',
      states: [
        { id: 'start', type: 'initial' },
        {
          id: 'Still',
          type: 'state',
          name: 'Standing still',
          description: 'It does not move.',
          entry: 'stop engine',
          do: 'wait',
          exit: 'start engine',
        },
        { id: 'Moving', type: 'state', name: 'On the way' },
        { id: 'Moving-start', type: 'initial', parent: 'Moving' },
        { id: 'Slow', type: 'state', name: 'Slow', parent: 'Moving' },
        { id: 'Fast', type: 'state', name: 'Fast', parent: 'Moving' },
        { id: 'Moving-end', type: 'final', parent: 'Moving' },
        { id: 'Deep', type: 'state', name: 'Deep', parent: 'Moving' },
        { id: 'Deeper', type: 'state', name: 'Deeper', parent: 'Deep' },
        { id: 'end', type: 'final' },
      ],
      transitions: [
        { id: 'start-Still', from: 'start', to: 'Still' },
        { id: 'Moving-start-Slow', from: 'Moving-start', to: 'Slow' },
        {
          id: 'Slow-Fast',
          from: 'Slow',
          to: 'Fast',
          trigger: 'push',
          guard: 'fuel is left',
          action: 'count',
        },
        { id: 'Fast-Moving-end', from: 'Fast', to: 'Moving-end' },
        { id: 'Still-Moving', from: 'Still', to: 'Moving', trigger: 'go' },
        { id: 'Moving-end-2', from: 'Moving', to: 'end' },
      ],
    });
  });

  it('accepts a text that starts with stateDiagram or stateDiagram-v2, for *.mmd and *.mermaid', () => {
    const [importer] = stateDiagramKind.importers ?? [];
    expect(importer?.filePatterns).toEqual(['*.mmd', '*.mermaid']);
    const accepts = (content: string) => importer!.accepts!([{ name: 'a.mmd', content }]);
    expect(accepts('stateDiagram\n')).toBe(true);
    expect(accepts('%% c\nstateDiagram-v2\n')).toBe(true);
    expect(accepts('classDiagram\n')).toBe(false);
    expect(readStateDiagramMermaid('stateDiagram\n  a').model.states).toHaveLength(1);
  });

  it('takes the name from the title, else from the file, and the description from accDescr', async () => {
    const [importer] = stateDiagramKind.importers ?? [];
    const named = async (content: string) =>
      (await importer!.import([{ name: 'shop.mermaid', content }])).model;

    expect(await named('stateDiagram\n')).toMatchObject({ name: 'shop' });
    expect(await named('---\ntitle: Orders\n---\nstateDiagram\n')).toMatchObject({
      name: 'Orders',
    });
    expect(
      await named('stateDiagram\n accTitle: T\n accDescr {\n has 1 state.\n }\n a'),
    ).toMatchObject({ name: 'T', description: 'has 1 state.' });
    // A text of its own keeps a sentence that looks like the one of the writer.
    expect(await named('stateDiagram\n accDescr: It has 1 state.\n a')).toMatchObject({
      description: 'It has 1 state.',
    });
  });

  it.each([
    ['a --> b : just text', { trigger: 'just text' }],
    ['a --> b : [ready]', { guard: 'ready' }],
    ['a --> b : / log', { action: 'log' }],
    ['a --> b : a [b] c', { trigger: 'a [b] c' }],
    ['a --> b : first<br/>second', { trigger: 'first\nsecond' }],
    ['a-->b:go', { trigger: 'go' }],
    ['a --> b :', {}],
  ])('splits the text of %j', (line, expected) => {
    const [transition] = read(line).transitions;
    expect(transition).toStrictEqual({
      id: 'a-b',
      from: 'a',
      to: 'b',
      ...expected,
    });
  });

  it('gives a state the place of its block, also when it is mentioned before', async () => {
    const model = await readValid('[*] --> a', 'state p {', '  a --> b', '}', 'state q { c }');
    expect(Object.fromEntries(model.states.map((s) => [s.id, s.parent]))).toEqual({
      start: undefined,
      a: 'p',
      p: undefined,
      b: 'p',
      q: undefined,
      c: 'q',
    });
  });

  it.each(['%%', '#'])('leaves out a comment with "%s" at the end of a statement', (mark) => {
    for (const comment of [`${mark} todo`, `${mark} x --> y`]) {
      const model = read(
        `direction LR ${comment}`,
        `a --> b ${comment}`,
        `state c ${comment}`,
        `d ${comment}`,
        `state p { ${comment}`,
        `} ${comment}`,
        `accDescr { x } ${comment}`,
      );
      expect(model.states.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd', 'p']);
      expect(model.transitions).toHaveLength(1);
      expect(model).toMatchObject({
        direction: 'left-right',
        description: 'x',
      });
    }
  });

  it('ends the name of a state before a "%%" that no space precedes', async () => {
    const model = await readValid('a --> b%%todo', 'b --> c');
    expect(model.states.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(model.transitions).toHaveLength(2);

    const ids = async (...lines: string[]) => (await readValid(...lines)).states.map((s) => s.id);
    expect(await ids('a%%b')).toEqual(['a']);
    expect(await ids('[*] --> a%%x')).toEqual(['start', 'a']);
    expect(await ids('a --> b%% the happy path')).toEqual(['a', 'b']);
    expect(await ids('a%%x --> b')).toEqual(['a']);
    expect(await ids('a%%x : text')).toEqual(['a']);
    expect(read('state a%%x').states.map((s) => s.id)).toEqual(['a']);
    expect(await ids('state "A" as a%%x')).toEqual(['a']);
    expect(await ids('state a%%x {', '}')).toEqual(['a%%x']);
    // Only a "state" statement and the names of the pseudostates make one of a comment.
    expect(await ids('state a%%x <<fork>>', 'a')).toEqual(['a']);
    expect(await ids('a%%x <<fork>>')).toEqual(['a']);
    expect(read('state a%%x [[link]] <<x>>').states.map((s) => s.id)).toEqual(['a']);
    expect(await ids('50% --> b%')).toEqual(['50%', 'b%']);
  });

  it('reads states named like the words "hide" and "direction"', async () => {
    const model = await readValid(
      'Hide --> Shown',
      'Hide : text',
      'Direction --> b',
      'direction : text',
      'b --> hide',
    );
    expect(model.states.map((s) => s.id)).toEqual([
      'Hide',
      'Shown',
      'Direction',
      'b',
      'direction',
      'hide',
    ]);
    expect(model.transitions).toHaveLength(3);
    expect(model.direction).toBeUndefined();
  });

  it('keeps a state with the name of a pseudostate apart from it', () => {
    const model = read('[*] --> start', 'start --> [*]', 'end');
    expect(model.states.map((s) => s.id)).toEqual(['start-2', 'start', 'end-2', 'end']);
  });

  it('reads the note of the writer next to a state with others inside', async () => {
    const model = await readValid(
      'state "P" as s0 {',
      '  a',
      '}',
      'note right of s0',
      '  About it',
      '  entry / log',
      'end note',
    );
    expect(model.states[0]).toStrictEqual({
      id: 's0',
      type: 'state',
      name: 'P',
      description: 'About it',
      entry: 'log',
    });
  });

  const REGIONS_NOTE = 'Concurrent regions are left out; their states lie together in their state.';
  const NOTES_NOTE = 'Notes are left out.';
  const STYLES_NOTE = 'Styles are left out.';
  const LINKS_NOTE = 'Links and callbacks are left out.';
  const DIRECTIONS_NOTE = 'Directions within a state are left out.';
  const SETTINGS_NOTE = 'Directives and settings of Mermaid are left out.';

  /** What is read of a text that Mermaid accepts. */
  const readWithNotes = async (...lines: string[]) => {
    const input = ['stateDiagram-v2', ...lines].join('\n');
    await mermaid.parse(input);
    const { model, notes } = readStateDiagramMermaid(input, { name: 'order' });
    expect(parseStateDiagram(serializeStateDiagram(model))).toStrictEqual(model);
    return {
      states: model.states.map(({ id }) => id),
      transitions: model.transitions.map(({ from, to }) => `${from}>${to}`),
      model,
      notes,
    };
  };

  it.each([
    ['<<choice>>', 'choice'],
    ['<<fork>>', 'fork'],
    ['<<join>>', 'join'],
    ['[[choice]]', 'choice'],
    ['[[fork]]', 'fork'],
    ['[[join]]', 'join'],
    ['<<Fork>>', 'fork'],
  ])('reads a %s as a state of its type, with its transitions', async (mark, type) => {
    const read = await readWithNotes(
      '  [*] --> a',
      '  a --> p : go',
      `  state p ${mark}`,
      '  p --> b',
      '  p --> [*]',
      '  b --> a',
    );
    expect(read.states).toEqual(['start', 'a', 'p', 'b', 'end']);
    expect(read.transitions).toEqual(['start>a', 'a>p', 'p>b', 'p>end', 'b>a']);
    expect(read.model.states.find(({ id }) => id === 'p')).toStrictEqual({
      id: 'p',
      type,
    });
    expect(read.notes).toEqual([]);
  });

  it('reads a pseudostate in a block into it, and the start that leads to it', async () => {
    const read = await readWithNotes(
      'state s {',
      '  state f <<fork>>',
      '  [*] --> f',
      '  f --> a',
      '}',
    );
    expect(read.states).toEqual(['s', 'f', 's-start', 'a']);
    expect(read.transitions).toEqual(['s-start>f', 'f>a']);
    expect(read.model.states[1]).toStrictEqual({
      id: 'f',
      type: 'fork',
      parent: 's',
    });
    expect(read.notes).toEqual([]);
  });

  it.each([
    ['state f <<fork>>\n state f {\n }', 3, 10],
    ['state f {\n }\n state f <<fork>>', 4, 10],
  ])('refuses a block of a pseudostate in %j', (body, line, column) => {
    const error = thrownBy(`stateDiagram-v2\n ${body}`) as DiagramFormatError;
    expect(error.message).toContain('has no block');
    expect(error.range).toMatchObject({ line, column });
  });

  it('reads the states of concurrent regions into their state', async () => {
    const read = await readWithNotes(
      'state s {',
      '  [*] --> a',
      '  --',
      '  [*] --> b',
      '  --',
      '  c',
      '}',
    );
    expect(read.states).toEqual(['s', 's-start', 'a', 'b', 'c']);
    expect(read.transitions).toEqual(['s-start>a', 's-start>b']);
    expect(read.model.states.slice(1).map((s) => s.parent)).toEqual(['s', 's', 's', 's']);
    expect(read.notes).toEqual([REGIONS_NOTE]);
  });

  it.each<[string, string[]]>([
    ['note right of a : text', ['a']],
    ['note left of a : text', ['a']],
    ['note left of a\n  x --> y\n end note', ['a']],
    ['note right of a\n  text\n end note', ['a']],
    ['note right of z : only here', ['a', 'z']],
    ['note "floating" as n', ['a']],
    ['note "over\n two lines" as n', ['a']],
    ['state p {\n c\n }\n note left of p\n x\n end note', ['a', 'p', 'c']],
    ['state p {\n c\n }\n note right of p : x', ['a', 'p', 'c']],
    ['state p {\n c\n }\n d\n note right of p\n x\n end note', ['a', 'p', 'c', 'd']],
  ])('leaves out the note %j and reads the rest', async (note, states) => {
    const read = await readWithNotes('a', note);
    expect(read.states).toEqual(states);
    expect(read.model.states.every((s) => !('description' in s))).toBe(true);
    expect(read.notes).toEqual([NOTES_NOTE]);
  });

  it('keeps the note of the writer and leaves out a second one', async () => {
    const note = ['note right of p', 'About', 'end note'];
    const once = await readWithNotes('state p {', 'a', '}', ...note);
    expect(once.notes).toEqual([]);
    const twice = await readWithNotes('state p {', 'a', '}', ...note, ...note);
    expect(twice.model.states[0]).toMatchObject({ description: 'About' });
    expect(twice.notes).toEqual([NOTES_NOTE]);
  });

  it.each<[string, string]>([
    ['classDef hot fill:#f00', STYLES_NOTE],
    ['class a hot', STYLES_NOTE],
    ['class a, b hot', STYLES_NOTE],
    ['style a fill:#f00', STYLES_NOTE],
    ['a:::hot', STYLES_NOTE],
    ['click a href "https://example.org"', LINKS_NOTE],
    ['click a "https://example.org" "tooltip"', LINKS_NOTE],
    ['hide empty description', SETTINGS_NOTE],
    ['scale 350 width', SETTINGS_NOTE],
    ['%%{init: {"theme": "dark"}}%%', SETTINGS_NOTE],
    ['%%{init: {\n "theme": "dark"\n }}%%', SETTINGS_NOTE],
  ])('leaves out %j and reads the rest', async (statement, note) => {
    const read = await readWithNotes('a --> b', statement, 'b --> c');
    expect(read.states).toEqual(['a', 'b', 'c']);
    expect(read.transitions).toEqual(['a>b', 'b>c']);
    expect(read.notes).toEqual([note]);
  });

  it('leaves out the classes given at a transition and at a state with a block', async () => {
    const read = await readWithNotes('[*]:::x --> a:::hot', 'a:::hot --> b:::hot : go');
    expect(read.transitions).toEqual(['start>a', 'a>b']);
    expect(read.model.transitions[1]).toMatchObject({ trigger: 'go' });
    expect(read.notes).toEqual([STYLES_NOTE]);

    // Mermaid has no class after `state`; here it says nothing either.
    const block = readStateDiagramMermaid('stateDiagram\n state p:::hot {\n a\n }');
    expect(block.model.states.map((s) => s.id)).toEqual(['p', 'a']);
    expect(block.notes).toEqual([STYLES_NOTE]);
  });

  it('leaves out settings before the diagram and keeps the title', async () => {
    const input = '---\ntitle: T\nconfig:\n  theme: dark\n---\nstateDiagram-v2\n a';
    await mermaid.parse(input);
    const { model, notes } = readStateDiagramMermaid(input);
    expect(model.name).toBe('T');
    expect(notes).toEqual([SETTINGS_NOTE]);
  });

  it('leaves out the direction of a state and keeps that of the diagram', async () => {
    const read = await readWithNotes('direction LR', 'state p {', ' direction BT', ' a', '}');
    expect(read.model.direction).toBe('left-right');
    expect(read.notes).toEqual([DIRECTIONS_NOTE]);
  });

  it('names each kind of thing once, in a fixed order', async () => {
    const read = await readWithNotes(
      'style a fill:#f00',
      'style b fill:#f00',
      'state p {',
      '  a',
      '  --',
      '  b',
      '  --',
      '  c',
      '}',
      'note left of a : x',
      'note left of b : y',
      'state f <<fork>>',
      'state j <<join>>',
    );
    expect(read.notes).toEqual([REGIONS_NOTE, NOTES_NOTE, STYLES_NOTE]);
  });

  it('keeps the texts of a choice, fork and join, and gives one without a text no name', async () => {
    const read = await readWithNotes(
      'state "Paid?" as c',
      'state c <<choice>>',
      'state f <<fork>>',
      'f : split',
      'state j <<join>>',
      '[*] --> c',
      'c --> f',
      'f --> j',
      'j --> [*]',
    );
    expect(read.notes).toEqual([]);
    const byId = (id: string) => read.model.states.find((state) => state.id === id);
    expect(byId('c')).toStrictEqual({ id: 'c', type: 'choice', name: 'Paid?' });
    expect(byId('f')).toStrictEqual({ id: 'f', type: 'fork', name: 'split' });
    expect(byId('j')).toStrictEqual({ id: 'j', type: 'join' });
  });

  it('keeps accDescr whole when its sentence counts other things than the states', async () => {
    const model = await readValid(
      'accDescr: The order has 3 states.',
      'state "Paid" as s1',
      'state "Open" as s2',
    );
    expect(model.description).toBe('The order has 3 states.');
  });

  it('takes the sentence of the writer off accDescr, but not a counted transition in a state', async () => {
    const model = await readValid(
      'accDescr: Mine. 2 states. In p: 3 transitions.',
      'state "p" as s1 {',
      '  state "3 transitions" as s2',
      '}',
    );
    expect(model.description).toBe('Mine.');
  });

  it('reads "linkStyle" before "-->" as the name of a state', async () => {
    const read = await readWithNotes('linkStyle --> b');
    expect(read.transitions).toEqual(['linkStyle>b']);
    expect(read.notes).toEqual([]);
  });

  it('does not repeat a long name in the ids of its start and end', () => {
    const name = 'a'.repeat(101);
    const { model } = readStateDiagramMermaid(`stateDiagram\n state ${name} {\n [*] --> b\n }`);
    expect(model.states.map((s) => s.id)).toEqual([name, 'start', 'b']);
  });

  it.each<[string, number, number, string]>([
    ['a <<fork>>', 2, 3, 'A choice, fork or join is written'],
    ['state a <<x>>', 2, 9, 'A choice, fork or join is written'],
    ['state "A <<fork>>" as a', 2, 18, 'This is no statement'],
    ['state p { %% <<fork>>\n a\n}', 4, 1, 'There is nothing'],
    ['a\n --\n b', 3, 2, 'This is no statement'],
    ['note over a : x', 2, 1, 'A note is written'],
    ['note right of : x', 2, 15, 'The name of a state'],
    ['note "a" n', 2, 10, 'An "as"'],
    ['note "a', 2, 6, 'The closing quote'],
    ['state p {\n a\n }\n note right of p\n x', 6, 3, 'The "end note"'],
    ['note left of a\n x', 3, 3, 'The "end note"'],
    ['class --> b', 2, 1, 'This is no statement'],
    ['style --> b', 2, 1, 'This is no statement'],
    ['click --> b', 2, 1, 'This is no statement'],
    ['scale --> b', 2, 1, 'This is no statement'],
    ['a:::', 2, 2, 'The name of a class'],
    ['  %%{init:', 2, 1, 'The "}%%"'],
    ['direction up', 2, 1, 'A direction is'],
    ['a b', 2, 3, 'Unexpected text'],
    ['a --> ', 2, 7, 'This is no statement'],
    ['[*]', 2, 4, 'A "-->"'],
    ['a :', 2, 3, 'A description'],
    ['state "a', 2, 7, 'The closing quote'],
    ['state "a" x', 2, 11, 'An "as"'],
    ['}', 2, 1, 'There is nothing'],
    ['state p {', 2, 10, 'The "}"'],
  ])('refuses %j at line %i, column %i', (body, line, column, message) => {
    const error = thrownBy(`stateDiagram-v2\n${body}`) as DiagramFormatError;
    expect(error).toBeInstanceOf(DiagramFormatError);
    expect(error.message).toContain(message);
    expect(error.range).toMatchObject({ line, column });
  });

  it('refuses another kind of diagram', () => {
    expect(thrownBy('gantt')).toMatchObject({ range: { line: 1, column: 1 } });
    expect(thrownBy('')).toBeInstanceOf(DiagramFormatError);
  });

  it('refuses states nested deeper than the drawing goes, also over several blocks', () => {
    const nested = thrownBy(`stateDiagram\n${'state a {\n'.repeat(101)}`) as DiagramFormatError;
    expect(nested.message).toContain('nested too deeply');
    const chain = Array.from({ length: 200 }, (_, i) => `state s${i} {\n state s${i + 1} {}\n }`);
    expect((thrownBy(`stateDiagram\n${chain.join('\n')}`) as Error).message).toContain(
      'nested too deeply',
    );
  });
});

/** A text as Mermaid can show it: on one line, and never empty. */
const shown = (value: string) => value.trim().replace(/\s+/g, ' ') || '\u00a0';

/**
 * A diagram without what the writer leaves out, with the states and transitions in a fixed order.
 * The id of a state in the text of the writer is `s` and its place in the list.
 */
function comparable(diagram: StateDiagram, named: (id: string) => string) {
  const byId = new Map(diagram.states.map((s) => [s.id, s]));
  const parentOf = (state: State): State | undefined => {
    const parent = byId.get(state.parent ?? '');
    if (parent?.type !== 'state') return undefined;
    const seen = new Set<State>();
    for (
      let at: State | undefined = parent;
      at?.type === 'state' && !seen.has(at);
      at = byId.get(at.parent ?? '')
    ) {
      if (at === state) return undefined;
      seen.add(at);
    }
    return parent;
  };
  // A state, choice, fork and join is known by its own id; an initial or final state by its parent.
  const key = (state: State) => {
    const parent = parentOf(state);
    return state.type !== 'initial' && state.type !== 'final'
      ? named(state.id)
      : `${state.type} of ${parent ? named(parent.id) : ''}`;
  };
  const drawn = diagram.transitions.flatMap((t) => {
    const from = byId.get(t.from);
    const to = byId.get(t.to);
    if (!from || !to || from.type === 'final' || to.type === 'initial') return [];
    return parentOf(from) === parentOf(to) ? [{ t, from, to }] : [];
  });
  const connected = new Set(drawn.flatMap(({ from, to }) => [key(from), key(to)]));
  const states = new Map<string, unknown>();
  for (const state of diagram.states) {
    const parent = parentOf(state);
    const place = { type: state.type, parent: parent && named(parent.id) };
    if (state.type === 'initial' || state.type === 'final') {
      if (connected.has(key(state))) states.set(key(state), place);
      continue;
    }
    if (state.type !== 'state') {
      states.set(key(state), place);
      continue;
    }
    const texts = (['name', 'description', 'entry', 'do', 'exit'] as const).flatMap((field) => {
      const value = state[field];
      if (value === undefined) return [];
      // An activity of only spaces shows nothing.
      if (field !== 'name' && field !== 'description' && !value.trim()) return [];
      return [[field, shown(value)]];
    });
    states.set(key(state), { ...place, ...Object.fromEntries(texts) });
  }
  return {
    name: diagram.name.trim() ? shown(diagram.name) : 'Untitled',
    description: diagram.description?.trim().replace(/\s+/g, ' ') || undefined,
    direction: diagram.direction,
    states: Object.fromEntries(states),
    transitions: drawn
      .map(({ t, from, to }) =>
        JSON.stringify([
          key(from),
          key(to),
          ...[t.trigger, t.guard, t.action].map((v) => v && shown(v)),
        ]),
      )
      .sort(),
  };
}

function expectReadBack(diagram: StateDiagram): void {
  const { model, notes } = readStateDiagramMermaid(renderStateDiagramMermaid(diagram));
  const places = new Map(diagram.states.map((s, i) => [s.id, `s${i}`]));
  expect(comparable(model, (id) => id)).toStrictEqual(comparable(diagram, (id) => places.get(id)!));
  expect(notes).toEqual([]);
}

// The reader leaves a history out, which the writer writes, and Mermaid has no history: here each is a state.
const readable = diagrams.map((diagram) => ({
  ...diagram,
  states: diagram.states.map((state): State =>
    state.type === 'history' ? { ...state, type: 'state', name: state.name ?? state.id } : state,
  ),
}));

describe('Mermaid state diagrams, property-based', () => {
  it('reads back what the writer wrote', () => {
    expect.hasAssertions();
    fc.assert(fc.property(readable, expectReadBack), RUNS);
  });

  it('reads back the texts that look like a part of the syntax', () => {
    expect.hasAssertions();
    const value = fc.oneof(
      fc.constantFrom(
        'entry / x',
        'do/x',
        'exit /',
        'a/b',
        '/ a',
        '[g] / a',
        'x\nend note\ny',
        'end note',
        'direction TB',
        '<br/>',
        '\\n',
        '%% {init}',
        '# a',
        '#35;',
        ': a',
        '- a',
        '1. a',
        'It has 2 states.',
      ),
      awkward.filter((v) => v !== ''),
    );
    fc.assert(
      fc.property(fc.array(value, { minLength: 8, maxLength: 8 }), (v) => {
        const state = (id: string, parent?: string): State => ({
          id,
          type: 'state',
          name: v[0]!,
          description: v[1]!,
          entry: v[2]!,
          do: v[3]!,
          exit: v[4]!,
          ...(parent !== undefined && { parent }),
        });
        const diagram: StateDiagram = {
          ...stateDiagramKind.create(v[5]!),
          description: v[6]!,
          states: [state('p'), state('a', 'p'), state('b', 'p'), { ...state('c'), entry: v[7]! }],
          transitions: [
            {
              id: 't',
              from: 'a',
              to: 'b',
              trigger: v[5]!,
              guard: v[6]!,
              action: v[7]!,
            },
          ],
        };
        expectReadBack(diagram);
        // Without activities a description still stays one.
        const bare: State = {
          id: 'a',
          type: 'state',
          name: v[0]!,
          description: v[1]!,
        };
        expectReadBack({ ...stateDiagramKind.create('A'), states: [bare] });
      }),
      RUNS,
    );
  });

  const piece = fc.oneof(
    fc.constantFrom(
      'state ',
      'note ',
      'right of ',
      'end note',
      ' as ',
      'direction ',
      'TB',
      '[*]',
      '-->',
      '--',
      '{',
      '}',
      '\n',
      ' ',
      '"',
      ':',
      '/',
      '[',
      ']',
      '<<',
      '>>',
      '%%',
      '#',
      '---',
      'title: ',
      'accTitle',
      'accDescr',
      'a',
      'b',
      's0',
      'entry /',
      '#35;',
      '%%{',
      '}%%',
      '<<fork>>',
      '[[join]]',
      'left of ',
      ':::',
      'classDef ',
      'class ',
      'style ',
      'click ',
      'scale 1 width',
    ),
    awkward,
  );

  it('gives a model that can be saved, or a format error with a position, for any text', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), fc.boolean(), (parts, headed) => {
        const input = (headed ? 'stateDiagram-v2\n' : '') + parts.join('');
        const error = thrownBy(input);
        const model = error === undefined ? readStateDiagramMermaid(input).model : undefined;
        expect(
          error === undefined ||
            (error instanceof DiagramFormatError && (error.range?.line ?? 0) > 0),
        ).toBe(true);
        expect(model && parseStateDiagram(serializeStateDiagram(model))).toStrictEqual(model);
      }),
      { numRuns: 2000 },
    );
  });

  const many = (text: string, times = 30_000) => text.repeat(times);
  it.each([
    ['spaces', `${' '.repeat(200_000)}x`],
    ['a long name', `${'a'.repeat(200_000)} --> b`],
    ['states', many('state a\n')],
    ['states on one line', many('state a { } ')],
    ['states with a text', `state "${'a'.repeat(200_000)}" as a`],
    ['open blocks', many('state a {\n')],
    ['transitions', many('a --> b : c [d] / e\n')],
    ['starts and ends', many('[*] --> a\na --> [*]\n')],
    ['starts in a state with a long name', `state ${'a'.repeat(100_000)} {\n${many('[*]-->b\n')}}`],
    ['brackets in a transition', `a --> b : ${'['.repeat(200_000)}`],
    ['descriptions', many('a : text\n')],
    ['pseudostates', many('state f <<fork>>\nf --> a\n')],
    ['pseudostates on one line', many('state a <<join>> ')],
    ['marks after many states', `${many('state a { } ')}%% <<fork>>`],
    ['open marks', `state ${many('<<fork')}`],
    ['regions', `state s {\n${many('--\n')}}`],
    ['regions on one line', `state s {${many('-- ', 100_000)}}`],
    ['one-line notes', many('note left of a : x\n')],
    ['long notes', many('note left of a\n x\n end note\n')],
    ['the note of the writer', `state p {\n}\nnote right of p\n${many('x\n')}end note`],
    ['an open note', `note left of a\n${many('x\n', 100_000)}`],
    ['floating notes on one line', many('note "x" as n\n')],
    ['an open floating note', `note "${many('\n', 100_000)}`],
    ['styles', many('classDef a fill:#f00\n')],
    ['a long list of classes', `class ${many('a, ', 100_000)}a b`],
    ['spaces in a list of classes', `class a${' '.repeat(200_000)}`],
    ['classes of states', `a${many(':::x')}`],
    ['links', many('click a href "x"\n')],
    ['an open link', `click a "${'x'.repeat(200_000)}`],
    ['settings', many('hide empty description\n')],
    ['directives', many('%%{a}%% ')],
    ['directives without an end in comments', many('%% %%{a\n')],
    ['comments', many('a --> b %% c\n')],
    ['an open description', `accDescr {${many('\n', 100_000)}`],
  ])('takes no longer than linear for %s', (_, body) => {
    const start = Date.now();
    const error = thrownBy(`stateDiagram-v2\n${body}`);
    expect(error === undefined || error instanceof DiagramFormatError).toBe(true);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
