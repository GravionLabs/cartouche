import {
  type ClassDiagram,
  classDiagramKind,
  NAVIGABILITIES,
  parseClassDiagram,
  RELATION_KINDS,
  renderClassDiagramPlantUml,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

const method = { visibility: '+', params: '', returns: '' } as const;

/** Everything a class diagram can hold, and what PlantUML cannot show. */
const everything: ClassDiagram = {
  ...classDiagramKind.create('Every "feature"'),
  description: 'What the writer\nknows.',
  direction: 'right-left',
  packages: [
    { id: 'p', name: 'Domain', layer: 'domain', description: 'The core.' },
    { id: 'q', name: 'Empty' },
  ],
  classes: [
    {
      id: 'a',
      name: 'Order<T>',
      package: 'p',
      stereotype: 'aggregate',
      abstract: true,
      attributes: [
        { visibility: '-', name: 'items', type: 'List<Item>[]' },
        { visibility: '#', static: true, name: 'count', type: '' },
      ],
      methods: [
        { ...method, name: 'total', params: 'tax: number', returns: 'Money' },
        { ...method, visibility: '~', static: true, name: 'create' },
        { ...method, visibility: '-', abstract: true, name: 'check' },
        { ...method, static: true, abstract: true, name: 'both' },
      ],
      notes: ['Holds the **items**.', 'end note'],
    },
    {
      id: 'b',
      name: 'Status',
      stereotype: 'enumeration',
      values: ['OPEN', '-1', 'done (all)'],
      attributes: [],
      methods: [],
    },
    { id: 'c', name: 'Lost', package: 'gone', attributes: [], methods: [] },
  ],
  relations: [
    ...RELATION_KINDS.map((kind) => ({ id: kind, kind, from: 'a', to: 'b' })),
    ...NAVIGABILITIES.map((navigable) => ({
      id: navigable,
      kind: 'association' as const,
      from: 'a',
      to: 'c',
      navigable,
    })),
    {
      id: 'm',
      kind: 'composition',
      from: 'a',
      to: 'b',
      navigable: 'to',
      label: 'has <some>',
      multiplicity: { from: '1', to: '0..*' },
    },
    { id: 'x', kind: 'dependency', from: 'a', to: 'nowhere' },
  ],
};

describe('renderClassDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderClassDiagramPlantUml(parseClassDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/order-domain.puml',
    );
  });

  it('writes every part of a class diagram as the golden file', async () => {
    await expect(renderClassDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes each kind of relation with its arrow, navigability and multiplicities', () => {
    const lines = renderClassDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'c0 -- c1',
        'c0 ..> c1',
        'c0 --|> c1',
        'c0 o-- c1',
        'c0 *-- c1',
        'c0 ..|> c1',
        'c0 --> c2',
        'c0 <-- c2',
        'c0 <--> c2',
        'c0 "1" *-- "0..*" c1 : has <U+003C>some<U+003E>',
      ]),
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderClassDiagramPlantUml({ ...classDiagramKind.create('A'), direction });
    expect(written).toBe(['@startuml', 'title A', ...expected, '@enduml', ''].join('\n'));
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = renderClassDiagramPlantUml(everything).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' layer of p0: domain",
        "' description of p0: The core.",
        "' unknown package of c2: gone",
        "' navigable of the composition below: to",
        "' dependency from a to nowhere: unknown class",
      ]),
    );
  });

  // PlantUML would show the last code of such a name as a generic parameter.
  it('keeps a name that ends with a code out of the box of a generic parameter', () => {
    const written = renderClassDiagramPlantUml({
      ...classDiagramKind.create('A'),
      classes: [{ id: 'a', name: 'List<T>', attributes: [], methods: [] }],
    });
    expect(written).toContain('\nclass "List<U+003C>T<U+003E> " as c0\n');
  });

  // PlantUML would skip a stereotype that starts with `<<<` and show nothing.
  it('keeps a stereotype that starts with a code apart from its marks', () => {
    const written = renderClassDiagramPlantUml({
      ...classDiagramKind.create('A'),
      classes: [{ id: 'a', name: 'A', stereotype: '@Entity', attributes: [], methods: [] }],
    });
    expect(written).toContain('\nclass "A" as c0 << <U+0040>Entity>>\n');
  });

  it('is the content of the PlantUML exporter', async () => {
    const diagram = parseClassDiagram(sample);
    const exporter = classDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(diagram, { baseName: 'orders' })).toEqual([
      {
        name: 'orders.puml',
        mediaType: 'text/x-plantuml',
        content: renderClassDiagramPlantUml(diagram),
      },
    ]);
  });
});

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

const NAME = `"${TEXT}"`;
const LINES = [
  /^@(start|end)uml$/u,
  new RegExp(`^title ${TEXT}$`, 'u'),
  /^' [^\n]*[^\\\n]$/u,
  new RegExp(`^package ${NAME} as p0 \\{$`, 'u'),
  new RegExp(`^ *(abstract )?class ${NAME} as c\\d( <<(?!<)${TEXT}>>)?( \\{)?$`, 'u'),
  new RegExp(`^ *\\{field\\} (\\{static\\} )?[+#~-]?${TEXT}( : ${TEXT})?$`, 'u'),
  new RegExp(
    `^ *\\{method\\} (\\{static\\} )?(\\{abstract\\} )?[+#~-]${TEXT}\\((${TEXT})?\\)( : ${TEXT})?$`,
    'u',
  ),
  /^ *\}$/u,
  new RegExp(
    `^c\\d( ${NAME})? (--|\\.\\.>|--\\|>|o--|\\*--|\\.\\.\\|>|-->|<--|<-->)( ${NAME})? c\\d( : ${TEXT})?$`,
    'u',
  ),
  new RegExp(`^note bottom of c\\d : ${TEXT}$`, 'u'),
];

const diagrams = record(
  {
    name: awkward,
    description: awkward,
    layer: awkward,
    className: awkward,
    stereotype: awkward,
    value: awkward,
    member: awkward,
    type: awkward,
    note: awkward,
    label: awkward,
    multiplicity: awkward,
    kind: fc.constantFrom(...RELATION_KINDS),
  },
  [
    'name',
    'description',
    'layer',
    'className',
    'stereotype',
    'value',
    'member',
    'type',
    'note',
    'label',
    'multiplicity',
    'kind',
  ] as never,
);

const build = (t: Record<string, string>): ClassDiagram => ({
  ...classDiagramKind.create(t['name']!),
  description: t['description'],
  packages: [{ id: 'p', name: t['className']!, layer: t['layer'] }],
  classes: [
    {
      id: 'a',
      name: t['className']!,
      package: 'p',
      stereotype: t['stereotype'],
      values: [t['value']!],
      attributes: [{ visibility: '+', name: t['member']!, type: t['type']! }],
      methods: [{ visibility: '-', name: t['member']!, params: t['type']!, returns: t['type']! }],
      notes: [t['note']!],
    },
  ],
  relations: [
    {
      id: 'r',
      kind: t['kind'] as ClassDiagram['relations'][number]['kind'],
      from: 'a',
      to: 'a',
      label: t['label'],
      multiplicity: { from: t['multiplicity'], to: t['multiplicity'] },
    },
    { id: 's', kind: 'association', from: 'a', to: t['label']! },
  ],
});

describe('class diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(diagrams, (t) => {
        const written = renderClassDiagramPlantUml(build(t as Record<string, string>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(15);
      }),
      RUNS,
    );
  });
});

describe('bends', () => {
  it('are left out', () => {
    const file = (bends: string) =>
      parseClassDiagram(
        'kind: class-diagram\nversion: 1\nname: A\nclasses: [{ id: a, name: A }, { id: b, name: B }]\n' +
          `relations: [{ id: r, kind: association, from: a, to: b${bends} }]\n`,
      );
    expect(renderClassDiagramPlantUml(file(', bends: [{ x: 1, y: 2 }]'))).toBe(
      renderClassDiagramPlantUml(file('')),
    );
  });
});
