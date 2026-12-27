import {
  CARDINALITIES,
  type ErDiagram,
  erDiagramKind,
  parseErDiagram,
  renderErDiagramPlantUml,
} from '@gravionlabs/cartouche-er';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from './testing/shop.er.yaml?raw';
import { nonEmpty, RUNS, text } from './testing-arbitraries';
import { diagrams } from './testing-diagrams';

const empty = () => erDiagramKind.create('A');
const entity = (id: string, name = id) => ({ id, name, attributes: [] });

/** Everything an entity-relationship diagram can hold, and what PlantUML cannot show. */
const everything: ErDiagram = {
  ...erDiagramKind.create('Every "feature"'),
  description: 'What the writer\nknows.',
  direction: 'right-left',
  entities: [
    {
      id: 'a',
      name: 'Customer',
      description: 'Who\nbuys.',
      attributes: [
        { name: 'email', type: 'varchar(255)', unique: true },
        { name: 'id', type: 'uuid', key: true },
        { name: 'phone', type: '', optional: true },
      ],
    },
    {
      id: 'b',
      name: 'Order <line>',
      attributes: [
        {
          name: 'customer_id',
          type: 'uuid',
          key: true,
          foreign: true,
          unique: true,
          optional: true,
        },
        { name: '-- **note** (x)', type: 'List<Item>[]' },
      ],
    },
    { id: 'c', name: 'Empty', attributes: [] },
  ],
  relationships: [
    ...CARDINALITIES.map((cardinality) => ({
      id: cardinality,
      from: 'a',
      to: 'b',
      label: cardinality,
      cardinality: { from: cardinality, to: cardinality },
    })),
    {
      id: 'i',
      from: 'b',
      to: 'c',
      identifying: true,
      label: 'has <some>',
      cardinality: { from: 'one', to: 'zero-or-many' },
    },
    { id: 's', from: 'c', to: 'c', cardinality: { from: 'zero-or-one', to: 'many' } },
    { id: 'x', from: 'a', to: 'nowhere', cardinality: { from: 'one', to: 'one' } },
  ],
};

describe('renderErDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderErDiagramPlantUml(parseErDiagram(sample))).toMatchFileSnapshot(
      'testing/__snapshots__/shop.puml',
    );
  });

  it('writes every part of an entity-relationship diagram as the golden file', async () => {
    await expect(renderErDiagramPlantUml(everything)).toMatchFileSnapshot(
      'testing/__snapshots__/everything.puml',
    );
  });

  it('writes the key above the other attributes, marks the keys and what is mandatory', () => {
    const written = renderErDiagramPlantUml(everything);
    expect(written).toContain(
      [
        'entity "Customer" as e0 {',
        '  {field} * id : uuid <<PK>>',
        '  --',
        '  {field} * email : varchar(255) <<UK>>',
        '  {field} phone',
        '}',
      ].join('\n'),
    );
    expect(written).toContain('\n  {field} customer_id : uuid <<PK>> <<FK>> <<UK>>\n');
    expect(written).toContain('\nentity "Empty" as e2\n');
  });

  it('writes each cardinality at either end, identifying or not, with the label', () => {
    const lines = renderErDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'e0 ||..|| e1 : one',
        'e0 |o..o| e1 : zero-or-one',
        'e0 }|..|{ e1 : many',
        'e0 }o..o{ e1 : zero-or-many',
        'e1 ||--o{ e2 : has <U+003C>some<U+003E>',
        'e2 |o..|{ e2',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = renderErDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' description of e0: Who buys.",
        "' relationship from a to nowhere: unknown entity",
      ]),
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderErDiagramPlantUml({ ...empty(), direction });
    expect(written).toBe(['@startuml', 'title A', ...expected, '@enduml', ''].join('\n'));
  });

  it('keeps entities of the same name apart', () => {
    const written = renderErDiagramPlantUml({
      ...empty(),
      entities: [entity('a', 'X'), entity('b', 'X')],
      relationships: [{ id: 'r', from: 'b', to: 'a', cardinality: { from: 'one', to: 'one' } }],
    });
    expect(written).toContain('\nentity "X" as e0\nentity "X" as e1\ne1 ||..|| e0\n');
  });

  // PlantUML would show the last code of such a name as a generic parameter.
  it('keeps a name that ends with a code out of the box of a generic parameter', () => {
    const written = renderErDiagramPlantUml({ ...empty(), entities: [entity('a', 'List<T>')] });
    expect(written).toContain('\nentity "List<U+003C>T<U+003E> " as e0\n');
  });

  it('is the content of the PlantUML exporter', async () => {
    const diagram = parseErDiagram(sample);
    const exporter = erDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(diagram, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderErDiagramPlantUml(diagram),
      },
    ]);
  });
});

/** Text as PlantUML takes it: no sign that could leave its place, except within a code. */
const TEXT = String.raw`(?:[^<>"'\\~\[\]{}%$@#&|\p{Cc}\n]|<U\+[0-9A-F]{4}>)+`;

const NAME = `"${TEXT}"`;
const END = String.raw`(\|\||\|o|\}\||\}o)(--|\.\.)(\|\||o\||\|\{|o\{)`;
const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^' [^\n]*[^\\\n]$/u,
  /^(top to bottom|left to right) direction$/u,
  new RegExp(`^entity ${NAME} as e\\d+( \\{)?$`, 'u'),
  new RegExp(`^  \\{field\\} (\\* )?${TEXT}( : ${TEXT})?( <<(PK|FK|UK)>>)*$`, 'u'),
  /^ {2}--$/u,
  /^\}$/u,
  new RegExp(`^e\\d+ ${END} e\\d+( : ${TEXT})?$`, 'u'),
];

/** Words that PlantUML would read as syntax. */
const awkward = fc.oneof(
  nonEmpty,
  text,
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
        "/'",
        "'/",
        '**',
        '//',
        '__',
        '--',
        '==',
        '..',
        '||--o{',
        '""',
        '~',
        '|',
        ':',
        '*',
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

/** Any diagram, with awkward words in every place for a text. */
const worded = fc
  .tuple(diagrams, fc.array(awkward, { minLength: 8, maxLength: 8 }))
  .map(([diagram, [a, b, c, d, e, f, g, h]]): ErDiagram => ({
    ...diagram,
    name: a!,
    description: b!,
    entities: diagram.entities.map((item) => ({
      ...item,
      id: `${item.id}${h!}`,
      name: c!,
      description: d!,
      attributes: item.attributes.map((x) => ({ ...x, name: e!, type: f! })),
    })),
    relationships: diagram.relationships.map((item) => ({
      ...item,
      from: `${item.from}${h!}`,
      to: `${item.to}${h!}`,
      label: g!,
    })),
  }));

describe('entity-relationship diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(fc.oneof(diagrams, worded), (diagram) => {
        const written = renderErDiagramPlantUml(diagram);
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines.filter((line) => line.startsWith('entity '))).toHaveLength(
          diagram.entities.length,
        );
        expect(lines.filter((line) => line.startsWith('  {field} '))).toHaveLength(
          diagram.entities.reduce((n, e) => n + e.attributes.length, 0),
        );
        expect(lines.filter((line) => /^e\d|unknown entity$/.test(line))).toHaveLength(
          diagram.relationships.length,
        );
      }),
      RUNS,
    );
  });
});
