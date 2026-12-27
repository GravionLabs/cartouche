import {
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityNode,
  activityDiagramKind,
  parseActivityDiagram,
  renderActivityDiagramPlantUml,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../testdata/activity-diagram/order.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

function diagram(nodes: ActivityNode[], flows: ActivityFlow[] = []): ActivityDiagram {
  return { ...activityDiagramKind.create('A'), nodes, flows };
}
const action = (id: string, more: Partial<ActivityNode> = {}): ActivityNode => ({
  id,
  type: 'action',
  name: id,
  ...more,
});
const to = (id: string, from: string, target: string, guard?: string): ActivityFlow => ({
  id,
  from,
  to: target,
  ...(guard === undefined ? {} : { guard }),
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything an activity diagram can hold, and what PlantUML cannot show. */
const everything: ActivityDiagram = {
  ...diagram(
    [
      { id: 'start', type: 'initial', lane: 'sales', description: 'Here it begins.' },
      action('check', { name: 'Check "it"', lane: 'sales', description: 'first\nstep' }),
      { id: 'choose', type: 'decision', name: 'Complete?', lane: 'stock', color: 'red' },
      { id: 'blank', type: 'decision' },
      { id: 'split', type: 'fork', lane: 'stock' },
      action('pack', { lane: 'twin' }),
      action('alone', { lane: 'gone' }),
      { id: 'again', type: 'initial' },
      { id: 'unused', type: 'initial' },
      { id: 'end', type: 'final', lane: 'sales' },
      { id: 'other', type: 'final' },
      { id: 'never', type: 'final' },
    ],
    [
      to('begin', 'start', 'check'),
      to('checked', 'check', 'choose'),
      to('no', 'choose', 'check', 'data is [missing]'),
      to('yes', 'choose', 'split', 'else'),
      to('one', 'split', 'pack'),
      to('two', 'split', 'blank'),
      to('self', 'blank', 'blank'),
      to('also', 'again', 'pack'),
      to('done', 'pack', 'end'),
      to('left', 'blank', 'other'),
      to('back', 'pack', 'start', 'redo'),
      to('after', 'end', 'check'),
      to('nowhere', 'check', 'nowhere', 'x'),
      to('nothing', 'nothing', 'check'),
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'right-left',
  spacing: 'spacious',
  lanes: [
    { id: 'sales', name: 'Sales {EU}' },
    { id: 'stock', name: 'Stock' },
    { id: 'twin', name: 'Stock' },
    { id: 'empty', name: 'n1' },
  ],
};

describe('renderActivityDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderActivityDiagramPlantUml(parseActivityDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/order.puml',
    );
  });

  it('writes every part of an activity diagram as the golden file', async () => {
    await expect(renderActivityDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('declares nodes in their partitions and writes a flow as an arrow with its guard', () => {
    const written = body(renderActivityDiagramPlantUml(everything)).join('\n');
    expect(written).toContain(
      [
        'partition "Sales <U+007B>EU<U+007D>" {',
        `  ' description of the initial node start not shown: Here it begins.`,
        `  ' description of Check "it" not shown: first step`,
        '  "Check <U+0022>it<U+0022>" as n1 -[hidden]-> n1',
        '}',
        'partition "Stock" {',
        '  ===n4=== -[hidden]-> ===n4===',
        '}',
        'partition "Stock<U+00A0>" {',
        '  "pack" as n5 -[hidden]-> n5',
        '}',
        'partition "n1<U+00A0>" {',
        '}',
        '"alone" as n6 -[hidden]-> n6',
      ].join('\n'),
    );
    expect(written).toContain(
      [
        'partition "Stock" {',
        '  n1 --> if "Complete?" as n2 then',
        '  endif',
        '}',
        '===n4=== -[hidden]-> ===n4===',
        '--> if "<U+00A0>" as n3 then',
        'endif',
        'partition "Sales <U+007B>EU<U+007D>" {',
        '  (*) --> n1',
        '}',
        'n2 -->[data is <U+005B>missing<U+005D>] n1',
        'n2 -->[else] ===n4===',
        '===n4=== --> n5',
        'n3 --> n3',
        '(*) --> n5',
        'partition "Sales <U+007B>EU<U+007D>" {',
        '  n5 --> (*)',
        '}',
        'n3 --> (*)',
      ].join('\n'),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderActivityDiagramPlantUml(everything)).map((line) => line.trim());
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: right-left",
        "' initial node again not shown apart: it is the one start of start",
        "' initial node unused not shown: no flow that is shown names it",
        "' final node other not shown apart: it is the one end of end",
        "' final node never not shown: no flow that is shown names it",
        "' flow back from pack to the initial node start with [redo] not shown: PlantUML has no arrow into an initial node",
        '\' flow after from the final node end to Check "it" not shown: PlantUML has no arrow out of a final node',
        '\' flow nowhere from Check "it" to nowhere (unknown) with [x] not shown: a node it names does not exist',
        '\' flow nothing from nothing (unknown) to Check "it" not shown: a node it names does not exist',
      ]),
    );
  });

  it('leaves no node and no flow out without a line or a comment', () => {
    const written = renderActivityDiagramPlantUml(everything);
    const declarations = everything.nodes.flatMap(({ type }, i) => {
      if (type === 'action') return [` as n${i} -[hidden]`];
      if (type === 'decision') return [` as n${i} then`];
      return type === 'fork' ? [`===n${i}=== -[hidden]`] : [];
    });
    expect(declarations.filter((declaration) => !written.includes(declaration))).toEqual([]);
    const lines = body(written).map((line) => line.trim());
    const arrows = lines.filter((line) => line.includes(' -->') && !line.startsWith("'"));
    const comments = lines.filter((line) => line.startsWith("' flow "));
    // One of the ten flows shown follows a bar, so its arrow has no source.
    const sourceless = lines.filter((line) => line.startsWith('-->'));
    expect([arrows.length, sourceless.length, comments.length]).toEqual([9, 1, 4]);
  });

  describe('a decision', () => {
    const decision = (id: string, more: Partial<ActivityNode> = {}): ActivityNode => ({
      id,
      type: 'decision',
      name: id,
      ...more,
    });
    const written = (nodes: ActivityNode[], flows: ActivityFlow[]) =>
      body(renderActivityDiagramPlantUml(diagram(nodes, flows)));

    it('is a diamond that free arrows lead to and from, written before them', () => {
      expect(
        written(
          [action('a'), decision('d'), decision('e')],
          [
            to('1', 'e', 'a', 'back'),
            to('2', 'd', 'e', 'yes'),
            to('3', 'a', 'd', 'go'),
            to('4', 'e', 'd'),
          ],
        ),
      ).toEqual([
        '"a" as n0 -[hidden]-> n0',
        'n0 -->[go] if "d" as n1 then',
        'endif',
        'n1 -->[yes] if "e" as n2 then',
        'endif',
        'n2 -->[back] n0',
        'n2 --> n1',
      ]);
    });

    it('is an activity and named in a comment without a flow from another node', () => {
      expect(written([action('a'), decision('d')], [to('1', 'd', 'd'), to('2', 'd', 'a')])).toEqual(
        [
          '"a" as n0 -[hidden]-> n0',
          "' decision d is shown as an activity, not as a diamond",
          '"d" as n1 -[hidden]-> n1',
          'n1 --> n1',
          'n1 --> n0',
        ],
      );
    });

    it('is an activity once in decisions that only each other lead to', () => {
      expect(
        written([decision('d'), decision('e')], [to('1', 'd', 'e'), to('2', 'e', 'd')]),
      ).toEqual([
        "' decision d is shown as an activity, not as a diamond",
        '"d" as n0 -[hidden]-> n0',
        'n0 --> if "e" as n1 then',
        'endif',
        'n1 --> n0',
      ]);
    });

    it('stands in its lane, also when the start that leads to it does not', () => {
      const result = renderActivityDiagramPlantUml({
        ...diagram(
          [{ id: 'i', type: 'initial', lane: 'a' }, decision('d', { lane: 'b' })],
          [to('1', 'i', 'd')],
        ),
        lanes: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
        ],
      });
      expect(body(result)).toEqual([
        'partition "A" {',
        '}',
        'partition "B" {',
        '}',
        "' lane of initial node i not shown",
        'partition "B" {',
        '  (*) --> if "d" as n1 then',
        '  endif',
        '}',
      ]);
    });
  });

  it('writes a start and an end that one arrow names into one partition', () => {
    const nodes: ActivityNode[] = [
      { id: 'i', type: 'initial', lane: 'a' },
      { id: 'f', type: 'final', lane: 'b' },
    ];
    const lanes = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ];
    const written = renderActivityDiagramPlantUml({
      ...diagram(nodes, [to('t', 'i', 'f')]),
      lanes,
    });
    expect(body(written)).toEqual([
      'partition "A" {',
      '}',
      'partition "B" {',
      '}',
      "' lane of final node f not shown",
      'partition "A" {',
      '  (*) --> (*)',
      '}',
    ]);
  });

  it('keeps a lane apart from the names PlantUML uses itself', () => {
    const written = renderActivityDiagramPlantUml({
      ...diagram([action('a')]),
      lanes: ['start', 'end', 'n0', '', ''].map((name, i) => ({ id: `l${i}`, name })),
    });
    expect(body(written).filter((line) => line.startsWith('partition'))).toEqual([
      'partition "start<U+00A0>" {',
      'partition "end<U+00A0>" {',
      'partition "n0<U+00A0>" {',
      'partition "<U+00A0>" {',
      'partition "<U+00A0><U+00A0>" {',
    ]);
  });

  it('writes an empty diagram', () => {
    expect(renderActivityDiagramPlantUml(activityDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderActivityDiagramPlantUml({
      ...activityDiagramKind.create('A'),
      direction,
    });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseActivityDiagram(sample);
    const exporter = activityDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.puml',
        mediaType: 'text/x-plantuml',
        content: renderActivityDiagramPlantUml(parsed),
      },
    ]);
  });
});

/** Text as PlantUML takes it: no sign that could leave its place, except within a code. */
const TEXT = String.raw`(?:[^<>"'\\~\[\]{}%$@#&|\p{Cc}\n\u2028\u2029]|<U\+[0-9A-F]{4}>)+`;

/** A node as an arrow names it. */
const REF = String.raw`(?:n\d+|===n\d+===|\(\*\))`;

const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^(?![^\n]*@start)(?: {2})?' [^\n]*[^\\\n]$/iu,
  /^(top to bottom|left to right) direction$/u,
  new RegExp(`^partition "${TEXT}" \\{$`, 'u'),
  /^\}$/u,
  new RegExp(`^(?: {2})?"${TEXT}" as (n\\d+) -\\[hidden\\]-> \\1$`, 'u'),
  /^(?: {2})?(===n\d+===) -\[hidden\]-> \1$/u,
  new RegExp(`^(?: {2})?${REF} -->(\\[${TEXT}\\])? ${REF}$`, 'u'),
  new RegExp(`^(?: {2})?(?:${REF} )?-->(\\[${TEXT}\\])? if "${TEXT}" as n\\d+ then$`, 'u'),
  /^(?: {2})?endif$/u,
];

/** Every line is one of those the writer makes, and every partition is closed. */
function expectInPlace(written: string): void {
  const lines = written.slice(0, -1).split('\n');
  expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
  expect(lines.filter((line) => line === '@startuml' || line === '@enduml')).toHaveLength(2);
  expect(lines.filter((line) => line.startsWith('partition '))).toHaveLength(
    lines.filter((line) => line === '}').length,
  );
}

/** Words that PlantUML would read as syntax. */
const awkward = fc.oneof(
  nonEmpty,
  fc.string({ unit: 'binary' }),
  fc
    .array(
      fc.constantFrom(
        '"',
        "'",
        '\\',
        '\n',
        '\r\n',
        '(*)',
        '===',
        '{',
        '}',
        '[',
        ']',
        ' --> ',
        '-[hidden]->',
        '@startuml',
        '@startmindmap',
        '@enduml',
        '!include ',
        'partition ',
        'if ',
        "/'",
        '**',
        '//',
        '--',
        '..',
        '~',
        ' as ',
        'n0',
        'start',
        '%',
        '$',
        'a',
        ' ',
      ),
      { maxLength: 8 },
    )
    .map((parts) => parts.join('')),
);

const names = ['name', 'description', 'lane', 'node', 'guard', 'id'] as const;
const texts = record(
  {
    name: awkward,
    description: awkward,
    lane: awkward,
    node: awkward,
    guard: awkward,
    id: awkward,
  },
  [...names],
);

const build = (t: Record<(typeof names)[number], string>): ActivityDiagram => ({
  ...diagram(
    [
      { id: `i ${t.id}`, type: 'initial', description: t.description, lane: 'l' },
      action(`a ${t.id}`, { name: t.node, description: t.description, lane: 'm' }),
      { id: `d ${t.id}`, type: 'decision', name: t.node },
      { id: `e ${t.id}`, type: 'final' },
    ],
    [
      to(t.id, `i ${t.id}`, `a ${t.id}`, t.guard),
      to('u', `a ${t.id}`, `d ${t.id}`, t.guard),
      to('v', `d ${t.id}`, `e ${t.id}`),
      to(t.id, `gone ${t.id}`, `a ${t.id}`, t.guard),
    ],
  ),
  name: t.name,
  description: t.description,
  lanes: [
    { id: 'l', name: t.lane },
    { id: 'm', name: t.lane },
  ],
});

describe('activity diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderActivityDiagramPlantUml(build(t as Required<typeof t>));
        expectInPlace(written);
        expect(new Set(written.match(/^partition .*$/gmu)).size).toBe(2);
      }),
      RUNS,
    );
  });

  it('writes any diagram', () => {
    expect.hasAssertions();
    fc.assert(
      fc.property(diagrams, (generated) => {
        expectInPlace(renderActivityDiagramPlantUml(generated));
      }),
      RUNS,
    );
  });
});
