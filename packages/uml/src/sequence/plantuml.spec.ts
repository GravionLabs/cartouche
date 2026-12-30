import {
  FRAGMENT_KINDS,
  MESSAGE_KINDS,
  PARTICIPANT_KINDS,
  parseSequenceDiagram,
  renderSequenceDiagramPlantUml,
  type SequenceDiagram,
  sequenceDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/place-order.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

/** Everything a sequence diagram can hold, and what PlantUML cannot show. */
const everything: SequenceDiagram = {
  ...sequenceDiagramKind.create('Every "feature"'),
  description: 'What the writer\nknows.',
  participants: PARTICIPANT_KINDS.map((kind) => ({ id: kind, name: `The ${kind}`, kind })),
  messages: [
    { id: '1', from: 'actor', to: 'participant', kind: 'sync', text: 'call()', activate: true },
    { id: '2', from: 'participant', to: 'boundary', kind: 'async', text: '<<fire>>' },
    { id: '3', from: 'participant', to: 'database', kind: 'create', text: 'new' },
    { id: '4', from: 'participant', to: 'database', kind: 'create', text: 'again' },
    ...FRAGMENT_KINDS.map((fragment) => ({
      fragment,
      label: `the ${fragment}`,
      messages: [
        { id: `${fragment}-1`, from: 'participant', to: 'control', kind: 'sync' as const },
      ],
      else: [{ label: 'otherwise', messages: [] }, { messages: [] }],
    })),
    { id: '5', ref: 'Pay', over: ['database', 'actor', 'entity'], file: 'pay.uml.yaml' },
    { id: '6', ref: 'Alone', over: ['entity'] },
    { id: '7', ref: 'Nobody', over: ['gone'] },
    { id: '8', from: 'participant', to: 'database', kind: 'destroy', text: 'drop' },
    { id: '9', from: 'participant', to: 'database', kind: 'destroy' },
    { id: '10', from: 'participant', to: 'participant', kind: 'sync', text: 'self' },
    { id: '11', from: 'participant', to: 'actor', kind: 'reply', text: 'done' },
    { id: '12', from: 'gone', to: 'actor', kind: 'sync', text: 'lost' },
    { id: '13', from: 'actor', to: 'control', kind: 'sync', activate: true },
  ],
  notes: [
    { on: ['actor'], text: 'Before all.' },
    { on: ['entity'], after: '1', text: 'After\nthe call.' },
    { on: ['gone'], after: '1', text: 'On nobody.' },
    { on: ['control'], after: 'gone', text: 'At the end.' },
  ],
};

describe('renderSequenceDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderSequenceDiagramPlantUml(parseSequenceDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/place-order.puml',
    );
  });

  it('writes every part of a sequence diagram as the golden file', async () => {
    await expect(renderSequenceDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes each kind of participant and message', () => {
    const lines = renderSequenceDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        ...PARTICIPANT_KINDS.map((kind, i) => `${kind} "The ${kind}" as p${i}`),
        'p0 -> p1 : call()',
        'p1 ->> p2 : <U+003C><U+003C>fire<U+003E><U+003E>',
        'create p5',
        'p1 -> p5 : new',
        'p1 -->> p0 : done',
        'destroy p5',
      ]),
    );
    expect(MESSAGE_KINDS).toEqual(['sync', 'async', 'reply', 'create', 'destroy']);
  });

  it('starts and ends activations', () => {
    const written = renderSequenceDiagramPlantUml({
      ...two(),
      messages: [
        { id: '1', from: 'a', to: 'b', kind: 'sync', activate: true },
        { id: '2', from: 'b', to: 'a', kind: 'reply' },
        { id: '3', from: 'a', to: 'b', kind: 'sync', activate: true },
      ],
    });
    expect(written).toContain(
      'p0 -> p1\nactivate p1\np1 -->> p0\ndeactivate p1\np0 -> p1\nactivate p1\ndeactivate p1\n',
    );
  });

  // PlantUML takes no `activate` after a `deactivate` of the same participant on one message.
  it('leaves an activation open and says so when a reply to itself would start it again', () => {
    const written = renderSequenceDiagramPlantUml({
      ...two(),
      messages: [
        { id: '1', from: 'a', to: 'a', kind: 'sync', activate: true },
        { id: '2', from: 'a', to: 'a', kind: 'reply', activate: true },
        { id: '3', from: 'a', to: 'a', kind: 'reply' },
      ],
    });
    expect(written).toContain(
      "\np0 -> p0\nactivate p0\np0 -->> p0\n' activate p0, which stays active\np0 -->> p0\ndeactivate p0\n@enduml",
    );
  });

  it('writes the activation of a destroyed participant as a comment', () => {
    const written = renderSequenceDiagramPlantUml({
      ...two(),
      messages: [
        { id: '1', from: 'a', to: 'b', kind: 'destroy', activate: true },
        { id: '2', from: 'a', to: 'b', kind: 'sync', activate: true },
      ],
    });
    expect(written).toContain(
      "\np0 -> p1\ndestroy p1\n' activate p1, which is destroyed\np0 -> p1\n' activate p1, which is destroyed\n@enduml",
    );
  });

  it('writes the unknown participants of a reference as a comment', () => {
    const written = renderSequenceDiagramPlantUml({
      ...two(),
      messages: [{ id: '1', ref: 'Pay', over: ['a', 'gone', 'lost'] }],
    });
    expect(written).toContain(
      "\n' unknown participants of the reference below: gone, lost\nref over p0 : Pay\n",
    );
  });

  it.each(FRAGMENT_KINDS)('writes %s with its branches', (fragment) => {
    const written = renderSequenceDiagramPlantUml({
      ...two(),
      messages: [{ fragment, label: 'x', messages: [], else: [{ label: 'y', messages: [] }] }],
    });
    expect(written).toContain(`\n${fragment} x\nelse y\nend\n`);
  });

  it('writes references and notes', () => {
    const lines = renderSequenceDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'ref over p0, p5 : Pay',
        'ref over p4 : Alone',
        'note over p0 : Before all.',
        'note over p4 : After the call.',
        'note over p3 : At the end.',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = renderSequenceDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' create p5, which took part already",
        "' file of the reference below: pay.uml.yaml",
        "' reference over no known participant: Nobody",
        "' destroy p5, which is destroyed already",
        "' sync from gone to actor, unknown participant: lost",
        "' note on unknown participant gone: On nobody.",
      ]),
    );
  });

  it('writes an empty diagram', () => {
    expect(renderSequenceDiagramPlantUml(sequenceDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it('is the content of the PlantUML exporter', async () => {
    const diagram = parseSequenceDiagram(sample);
    const exporter = sequenceDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(diagram, { baseName: 'order' })).toEqual([
      {
        name: 'order.puml',
        mediaType: 'text/x-plantuml',
        content: renderSequenceDiagramPlantUml(diagram),
      },
    ]);
  });
});

function two(): SequenceDiagram {
  return {
    ...sequenceDiagramKind.create('A'),
    participants: [
      { id: 'a', name: 'A', kind: 'participant' },
      { id: 'b', name: 'B', kind: 'participant' },
    ],
  };
}

/** Text as PlantUML takes it: no sign that could leave its place, except within a code. */
const TEXT = String.raw`(?:[^<>"'\\~\[\]{}%$@#&|\p{Cc}\n]|<U\+[0-9A-F]{4}>)+`;

/** Words that PlantUML would read as syntax. */
const awkward = fc.oneof(
  nonEmpty,
  fc
    .array(
      fc.constantFrom(
        '"',
        "'",
        '\\',
        '\n',
        '\r\n',
        '<',
        '>',
        '<<',
        '>>',
        '{',
        '}',
        '[[',
        ']]',
        '%',
        '$',
        '!',
        '@enduml',
        '@startuml',
        '!include ',
        'end',
        'end note',
        "/'",
        "'/",
        '**',
        '//',
        '__',
        '--',
        '==',
        '..',
        '""',
        '~',
        '|',
        ':',
        ' as ',
        '#',
        '&#',
        'a',
        ' ',
      ),
      { minLength: 1, maxLength: 8 },
    )
    .map((parts) => parts.join('')),
);

const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^ *' [^\n]*[^\\\n]$/u,
  new RegExp(`^participant "${TEXT}" as p\\d$`, 'u'),
  new RegExp(`^ *p\\d (->|->>|-->>) p\\d( : ${TEXT})?$`, 'u'),
  new RegExp(`^ *(alt|else)( ${TEXT})?$`, 'u'),
  /^ *end$/u,
  new RegExp(`^ *(ref|note) over p\\d : ${TEXT}$`, 'u'),
];

const diagrams = record(
  { name: awkward, description: awkward, participant: awkward, text: awkward, label: awkward },
  ['name', 'description', 'participant', 'text', 'label'],
);

const build = (t: Record<string, string>): SequenceDiagram => ({
  ...sequenceDiagramKind.create(t['name']!),
  description: t['description'],
  participants: [{ id: 'a', name: t['participant']!, kind: 'participant' }],
  messages: [
    {
      fragment: 'alt',
      label: t['label'],
      messages: [{ id: '1', from: 'a', to: 'a', kind: 'sync', text: t['text'] }],
      else: [{ label: t['label'], messages: [] }],
    },
    { id: '2', ref: t['text']!, over: ['a', `x${t['label']}`], file: t['label'] },
    { id: '3', from: 'a', to: t['label']!, kind: 'sync', text: t['text'] },
  ],
  notes: [
    { on: ['a'], after: '1', text: t['text']! },
    { on: [t['label']!], text: t['text']! },
  ],
});

describe('sequence diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(diagrams, (t) => {
        const written = renderSequenceDiagramPlantUml(build(t as Record<string, string>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(15);
      }),
      RUNS,
    );
  });
});
