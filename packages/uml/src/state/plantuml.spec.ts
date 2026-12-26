import {
  parseStateDiagram,
  renderStateDiagramPlantUml,
  type State,
  type StateDiagram,
  stateDiagramKind,
  type Transition,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../testdata/state-diagram/order.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

function diagram(states: State[], transitions: Transition[] = []): StateDiagram {
  return { ...stateDiagramKind.create('A'), states, transitions };
}
const state = (id: string, more: Partial<State> = {}): State => ({
  id,
  type: 'state',
  name: id,
  ...more,
});
const to = (id: string, from: string, target: string, more: Partial<Transition> = {}) => ({
  id,
  from,
  to: target,
  ...more,
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a state diagram can hold, and what PlantUML cannot show. */
const everything: StateDiagram = {
  ...diagram(
    [
      { id: 'start', type: 'initial' },
      state('open', {
        name: 'Open "now"',
        description: 'Not yet paid.',
        entry: 'reserve stock',
        do: 'wait',
        exit: 'release stock',
        color: 'red',
      }),
      { id: 'inner', type: 'initial', parent: 'open' },
      state('unpaid', { name: 'Unpaid', parent: 'open', do: 'wait for payment' }),
      state('paid', { name: 'Paid<T>', parent: 'open' }),
      state('deep', { name: 'Deep', parent: 'paid', description: '----' }),
      { id: 'done', type: 'final', parent: 'open', name: 'Done', entry: 'log' },
      { id: 'end', type: 'final' },
      state('lost', { name: 'Lost', parent: 'gone' }),
      state('self', { name: 'Self', parent: 'self' }),
    ],
    [
      to('create', 'start', 'open'),
      to('first', 'inner', 'unpaid'),
      to('pay', 'unpaid', 'paid', {
        trigger: 'payment received',
        guard: 'amount is complete',
        action: 'send receipt',
      }),
      to('trigger', 'open', 'open', { trigger: 'again' }),
      to('guard', 'paid', 'done', { guard: 'ok' }),
      to('action', 'deep', 'end', { action: 'clean up' }),
      to('abort', 'unpaid', 'end', { trigger: 'abort' }),
      to('nowhere', 'open', 'nowhere', { trigger: 'x', guard: 'y' }),
      to('nothing', 'nothing', 'open'),
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'bottom-top',
  spacing: 'spacious',
};

describe('renderStateDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderStateDiagramPlantUml(parseStateDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/order.puml',
    );
  });

  it('writes every part of a state diagram as the golden file', async () => {
    await expect(renderStateDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes states inside states, initial and final states, activities and transitions', () => {
    const lines = body(renderStateDiagramPlantUml(everything));
    expect(lines.join('\n')).toContain(
      [
        'state s0 <<start>>',
        'state "Open <U+0022>now<U+0022>" as s1 {',
        '  state s2 <<start>>',
        '  state "Unpaid" as s3',
        '  s3 : do / wait for payment',
        '  state "Paid<U+003C>T<U+003E>" as s4 {',
        '    state "Deep" as s5',
        '    s5 : <U+002D><U+002D><U+002D><U+002D>',
        '  }',
        "  ' text of s6: Done; entry / log",
        '  state s6 <<end>>',
        '}',
        's1 : Not yet paid.',
        's1 : entry / reserve stock',
        's1 : do / wait',
        's1 : exit / release stock',
        'state s7 <<end>>',
      ].join('\n'),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        's0 --> s1',
        's2 --> s3',
        's3 --> s4 : payment received [amount is complete] / send receipt',
        's1 --> s1 : again',
        's4 --> s6 : [ok]',
        's5 --> s7 : / clean up',
        's3 --> s7 : abort',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderStateDiagramPlantUml(everything));
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: bottom-top",
        "' parent of s8 not shown: gone",
        'state "Lost" as s8',
        "' parent of s9 not shown: self",
        'state "Self" as s9',
        "' transition from open to nowhere with x [y]: unknown state",
        "' transition from nothing to open: unknown state",
      ]),
    );
    expect(lines.filter((line) => line.includes('-->'))).toHaveLength(7);
  });

  it('writes states whose parents form a circle or are pseudostates outside every block', () => {
    const written = renderStateDiagramPlantUml(
      diagram([
        state('a', { parent: 'b' }),
        state('b', { parent: 'a' }),
        { id: 'i', type: 'initial' },
        state('c', { parent: 'i' }),
      ]),
    );
    expect(body(written)).toEqual([
      "' parent of s0 not shown: b",
      'state "a" as s0',
      "' parent of s1 not shown: a",
      'state "b" as s1',
      'state s2 <<start>>',
      "' parent of s3 not shown: i",
      'state "c" as s3',
    ]);
  });

  it('writes an empty diagram', () => {
    expect(renderStateDiagramPlantUml(stateDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderStateDiagramPlantUml({ ...stateDiagramKind.create('A'), direction });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseStateDiagram(sample);
    const exporter = stateDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.puml',
        mediaType: 'text/x-plantuml',
        content: renderStateDiagramPlantUml(parsed),
      },
    ]);
  });
});

/** Text as PlantUML takes it: no sign that could leave its place, except within a code. */
const TEXT = String.raw`(?:[^<>"'\\~\[\]{}%$@#&|\p{Cc}\n\u2028\u2029]|<U\+[0-9A-F]{4}>)+`;

/** Words that PlantUML would read as syntax. */
const awkward = fc.oneof(
  nonEmpty,
  fc.string({ unit: 'binary', minLength: 1 }),
  fc
    .array(
      fc.constantFrom(
        '"',
        "'",
        '\\',
        '\n',
        '\r\n',
        '<<start>>',
        '<<end>>',
        '{',
        '}',
        '[*]',
        '[[',
        ']]',
        ' --> ',
        '@enduml',
        '!include ',
        'end note',
        "/'",
        '**',
        '//',
        '--',
        '||',
        '..',
        '~',
        ':',
        ' as ',
        '#',
        '%',
        '$',
        'a',
        ' ',
      ),
      { minLength: 1, maxLength: 8 },
    )
    .map((parts) => parts.join('')),
);

/** A label: the trigger, the guard in brackets and the action after a slash. */
const LABEL = `(${TEXT})?( ?\\[${TEXT}\\])?( ?/ ${TEXT})?`;
const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^ *' [^\n]*[^\\\n]$/u,
  /^(top to bottom|left to right) direction$/u,
  new RegExp(`^ *state "${TEXT}" as s\\d( \\{)?$`, 'u'),
  /^ *state s\d <<(start|end)>>$/u,
  new RegExp(`^ *s\\d : ${TEXT}$`, 'u'),
  /^ *\}$/u,
  new RegExp(`^s\\d --> s\\d( : ${LABEL})?$`, 'u'),
];

const names = [
  'name',
  'description',
  'state',
  'activity',
  'pseudo',
  'trigger',
  'guard',
  'action',
  'missing',
] as const;
const texts = record(
  {
    name: awkward,
    description: awkward,
    state: awkward,
    activity: awkward,
    pseudo: awkward,
    trigger: awkward,
    guard: awkward,
    action: awkward,
    missing: awkward,
  },
  [...names],
);

const build = (t: Record<(typeof names)[number], string>): StateDiagram => ({
  ...diagram(
    [
      state('a', { name: t.state, description: t.activity, entry: t.activity }),
      state('b', { name: t.state, parent: 'a', do: t.activity, exit: t.activity }),
      { id: 'i', type: 'initial', name: t.pseudo, description: t.pseudo },
      state('c', { parent: `gone ${t.missing}` }),
    ],
    [
      to('t', 'i', 'b', { trigger: t.trigger, guard: t.guard, action: t.action }),
      to('u', 'a', `gone ${t.missing}`, { trigger: t.trigger }),
    ],
  ),
  name: t.name,
  description: t.description,
});

describe('state diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderStateDiagramPlantUml(build(t as Required<typeof t>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(17);
      }),
      RUNS,
    );
  });
});
