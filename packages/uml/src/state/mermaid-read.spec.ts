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
  readStateDiagramMermaid(['stateDiagram-v2', ...lines].join('\n'), { name: 'order' }).model;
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
    expect(transition).toStrictEqual({ id: 'a-b', from: 'a', to: 'b', ...expected });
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
      expect(model).toMatchObject({ direction: 'left-right', description: 'x' });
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

  it.each<[string, number, number, string]>([
    ['state a <<choice>>', 2, 9, 'Choice, fork and join'],
    ['state a <<fork>>', 2, 9, 'Choice, fork and join'],
    ['state a [[join]]', 2, 9, 'Choice, fork and join'],
    ['a <<fork>>', 2, 3, 'Choice, fork and join'],
    ['state a%%x <<fork>>', 2, 12, 'Choice, fork and join'],
    ['state a%%x<<choice>>', 2, 11, 'Choice, fork and join'],
    ['state a%%x [[join]]', 2, 12, 'Choice, fork and join'],
    ['state "A" as a%%x <<fork>>', 2, 19, 'Choice, fork and join'],
    ['state a %% was <<fork>>', 2, 16, 'Choice, fork and join'],
    ['state a # was [[Choice]]', 2, 15, 'Choice, fork and join'],
    ['state p { %% <<fork>>\n a\n}', 2, 14, 'Choice, fork and join'],
    ['state "A <<fork>>" as a', 2, 10, 'Choice, fork and join'],
    ['state "A" as a:t <<fork>>', 2, 18, 'Choice, fork and join'],
    ['state p {\n a\n --\n b\n }', 4, 2, 'Concurrent regions'],
    ['a\n note right of a : text', 3, 2, 'A note'],
    ['a\n note left of a\n x\n end note', 3, 2, 'A note'],
    ['a\n note right of a\n x\n end note', 3, 2, 'A note'],
    ['state p {\n a\n }\n b\n note right of p\n x\n end note', 6, 2, 'A note'],
    ['note "floating" as n', 2, 1, 'A note'],
    ['state p {\n a\n }\n note right of p\n x', 6, 3, 'The "end note"'],
    ['classDef hot fill:#f00', 2, 1, 'Styles'],
    ['class a hot', 2, 1, 'Styles'],
    ['style a fill:#f00', 2, 1, 'Styles'],
    ['a:::hot', 2, 2, 'Styles'],
    ['a --> b:::hot', 2, 8, 'Styles'],
    ['click a href "x"', 2, 1, 'Links'],
    ['hide empty description', 2, 1, 'Directives and settings'],
    ['scale 350 width', 2, 1, 'Directives and settings'],
    ['  %%{init: {"theme": "dark"}}%%', 2, 3, 'Directives and settings'],
    ['%% %%{init: {}}%%', 2, 1, 'Directives and settings'],
    ['state p {\n direction LR\n }', 3, 2, 'A direction of its own'],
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

  it('refuses settings before the diagram, and another kind of diagram', () => {
    const settings = thrownBy('---\nconfig:\n---\nstateDiagram') as DiagramFormatError;
    expect(settings.range).toMatchObject({ line: 2, column: 1 });
    expect(thrownBy('flowchart TD')).toMatchObject({ range: { line: 1, column: 1 } });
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
  const key = (state: State) => {
    const parent = parentOf(state);
    return state.type === 'state'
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
    if (state.type !== 'state') {
      if (connected.has(key(state))) states.set(key(state), place);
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

describe('Mermaid state diagrams, property-based', () => {
  it('reads back what the writer wrote', () => {
    expect.hasAssertions();
    fc.assert(fc.property(diagrams, expectReadBack), RUNS);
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
            { id: 't', from: 'a', to: 'b', trigger: v[5]!, guard: v[6]!, action: v[7]! },
          ],
        };
        expectReadBack(diagram);
        // Without activities a description still stays one.
        const bare: State = { id: 'a', type: 'state', name: v[0]!, description: v[1]! };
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
});
