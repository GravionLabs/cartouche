import {
  type C4Diagram,
  c4DiagramKind,
  parseC4Diagram,
  renderC4DiagramPlantUml,
} from '@gravionlabs/cartouche-c4';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../testdata/c4-diagram/container.c4.yaml?raw';
import type { C4Element, C4Relation } from './model';
import { nonEmpty, record, RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';

function diagram(elements: C4Element[], relations: C4Relation[] = []): C4Diagram {
  return { ...c4DiagramKind.create('A'), elements, relations };
}
const element = (id: string, more: Partial<C4Element> = {}): C4Element => ({
  id,
  type: 'system',
  name: id,
  ...more,
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a C4 diagram can hold, and what PlantUML cannot show. */
const everything: C4Diagram = {
  ...diagram(
    [
      element('buyer', { type: 'person', name: 'Buyer', description: 'Who\nbuys.' }),
      element('shop', { type: 'boundary', name: 'Shop "v2"' }),
      element('web', {
        type: 'container',
        name: 'Web <app>',
        technology: 'Angular [21]',
        parent: 'shop',
      }),
      element('db', {
        type: 'container',
        name: 'Database',
        technology: 'PostgreSQL',
        shape: 'database',
        parent: 'shop',
        color: 'red',
      }),
      element('inner', { type: 'boundary', name: 'Workers', parent: 'shop' }),
      element('jobs', { type: 'container', name: 'Jobs', shape: 'queue', parent: 'inner' }),
      element('pay', { name: 'Payments', external: true }),
      element('agent', { type: 'person', name: 'Agent', external: true }),
      element('later', { type: 'boundary', name: 'Later', external: true }),
      element('lost', { name: 'Lost', parent: 'gone' }),
      element('under', { name: 'Under', parent: 'pay' }),
    ],
    [
      { id: '1', from: 'buyer', to: 'web', text: 'Orders "goods"', technology: 'HTTPS' },
      { id: '2', from: 'web', to: 'db', text: 'Reads\nand writes' },
      { id: '3', from: 'web', to: 'jobs', technology: 'AMQP' },
      { id: '4', from: 'web', to: 'pay', text: '  ', technology: ' ' },
      { id: '5', from: 'web', to: 'nowhere', text: 'x', technology: 'y' },
      { id: '6', from: 'nothing', to: 'web' },
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'right-left',
  spacing: 'spacious',
};

describe('renderC4DiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderC4DiagramPlantUml(parseC4Diagram(sample))).toMatchFileSnapshot(
      '__snapshots__/container.puml',
    );
  });

  it('writes every part of a C4 diagram as the golden file', async () => {
    await expect(renderC4DiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes persons, systems, containers, boundaries and what is external', () => {
    const lines = body(renderC4DiagramPlantUml(everything));
    expect(lines.join('\n')).toContain(
      [
        'actor "Buyer" as n0 <<person>>',
        'rectangle "Shop <U+0022>v2<U+0022>" as n1 <<boundary>> {',
        '  rectangle "Web <U+003C>app<U+003E>" as n2 <<container: Angular <U+005B>21<U+005D> >>',
        '  database "Database" as n3 <<container: PostgreSQL>>',
        '  rectangle "Workers" as n4 <<boundary>> {',
        '    queue "Jobs" as n5 <<container>>',
        '  }',
        '}',
        'rectangle "Payments" as n6 <<external system>>',
        'actor "Agent" as n7 <<external person>>',
        'rectangle "Later" as n8 <<external boundary>>',
      ].join('\n'),
    );
  });

  it('writes the relations with their text and technology', () => {
    const lines = body(renderC4DiagramPlantUml(everything));
    expect(lines.filter((line) => line.includes('-->'))).toEqual([
      'n0 --> n2 : Orders <U+0022>goods<U+0022>\\n[HTTPS]',
      'n2 --> n3 : Reads and writes',
      'n2 --> n5 : <U+005B>AMQP<U+005D>',
      'n2 --> n6',
    ]);
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderC4DiagramPlantUml(everything));
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: right-left",
        'left to right direction',
        "' description of n0: Who buys.",
        "' parent of n9 not shown: gone",
        'rectangle "Lost" as n9 <<system>>',
        "' parent of n10 not shown: pay",
        'rectangle "Under" as n10 <<system>>',
        "' relation from web to nowhere with x [y]: unknown element",
        "' relation from nothing to web: unknown element",
      ]),
    );
  });

  it('writes elements whose parents form a circle outside every block', () => {
    const written = renderC4DiagramPlantUml(
      diagram([
        element('a', { type: 'boundary', parent: 'b' }),
        element('b', { type: 'boundary', parent: 'a' }),
      ]),
    );
    expect(body(written)).toEqual([
      "' parent of n0 not shown: b",
      'rectangle "a" as n0 <<boundary>>',
      "' parent of n1 not shown: a",
      'rectangle "b" as n1 <<boundary>>',
    ]);
  });

  it('writes a name of only white space and no technology of only white space', () => {
    const written = renderC4DiagramPlantUml(
      diagram([element('a', { type: 'container', name: ' ', technology: ' ' })]),
    );
    expect(body(written)).toEqual(['rectangle "<U+00A0>" as n0 <<container>>']);
  });

  // PlantUML would lose the last `>` of such a stereotype.
  it('keeps a space between a code at the end of a technology and the end of the stereotype', () => {
    const written = renderC4DiagramPlantUml(
      diagram([element('a', { type: 'container', technology: 'C#' })]),
    );
    expect(body(written)).toEqual(['rectangle "a" as n0 <<container: C<U+0023> >>']);
  });

  it('writes an empty diagram', () => {
    expect(renderC4DiagramPlantUml(c4DiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderC4DiagramPlantUml({ ...c4DiagramKind.create('A'), direction });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseC4Diagram(sample);
    const exporter = c4DiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderC4DiagramPlantUml(parsed),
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
        '\\n',
        '\n',
        '\r\n',
        '<<',
        '>>',
        '(',
        ')',
        '{',
        '}',
        '[',
        ']',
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

const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^ *' [^\n]*[^\\\n]$/u,
  new RegExp(`^ *(actor|rectangle|database|queue) "${TEXT}" as n\\d << ?${TEXT}>>( \\{)?$`, 'u'),
  /^ *\}$/u,
  new RegExp(`^n\\d --> n\\d( : (${TEXT}(\\\\n\\[${TEXT}\\])?))?$`, 'u'),
];

const names = ['name', 'description', 'element', 'technology', 'said', 'how', 'missing'] as const;
const texts = record(
  {
    name: awkward,
    description: awkward,
    element: awkward,
    technology: awkward,
    said: awkward,
    how: awkward,
    missing: awkward,
  },
  [...names],
);

const build = (t: Record<(typeof names)[number], string>): C4Diagram => {
  const gone = `gone ${t.missing}`;
  const relation = { text: t.said, technology: t.how };
  return {
    ...diagram(
      [
        element('a', { type: 'boundary', name: t.element, description: t.description }),
        element('b', {
          type: 'container',
          name: t.element,
          technology: t.technology,
          parent: 'a',
        }),
        element('p', { type: 'person', name: t.element, external: true }),
        element('c', { parent: gone }),
      ],
      [
        { id: 't', from: 'p', to: 'b', ...relation },
        { id: 'u', from: 'p', to: gone, ...relation },
      ],
    ),
    name: t.name,
    description: t.description,
  };
};

describe('C4 diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderC4DiagramPlantUml(build(t as Required<typeof t>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(13);
      }),
      RUNS,
    );
  });
});
