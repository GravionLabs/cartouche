import {
  parseUseCaseDiagram,
  renderUseCaseDiagramPlantUml,
  type UseCaseDiagram,
  type UseCaseElement,
  useCaseDiagramKind,
  type UseCaseRelation,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../testdata/use-case-diagram/shop.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

function diagram(elements: UseCaseElement[], relations: UseCaseRelation[] = []): UseCaseDiagram {
  return { ...useCaseDiagramKind.create('A'), elements, relations };
}
const element = (id: string, more: Partial<UseCaseElement> = {}): UseCaseElement => ({
  id,
  type: 'use-case',
  name: id,
  ...more,
});
const relation = (
  kind: UseCaseRelation['kind'],
  from: string,
  to: string,
  label?: string,
): UseCaseRelation => ({
  id: `${kind} ${from} ${to}`,
  kind,
  from,
  to,
  ...(label === undefined ? {} : { label }),
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a use case diagram can hold, and what PlantUML cannot show. */
const everything: UseCaseDiagram = {
  ...diagram(
    [
      element('shop', { type: 'system', name: 'Web "shop"', description: 'All\nof it.' }),
      element('order', { name: 'Place <order>', parent: 'shop', color: 'red' }),
      element('pay', { name: 'Pay', parent: 'shop', description: 'By card.' }),
      element('customer', { type: 'actor', name: 'Customer' }),
      element('bank', { type: 'actor', name: 'Bank', stereotype: 'system' }),
      element('admin', { type: 'actor', name: 'Admin', stereotype: '(x)', parent: 'shop' }),
      element('empty', { type: 'system', name: 'Later' }),
      element('help', { name: 'Help', parent: 'gone' }),
    ],
    [
      relation('association', 'customer', 'order'),
      relation('association', 'bank', 'pay', 'is "asked"'),
      relation('include', 'order', 'pay'),
      relation('extend', 'help', 'order', 'on <demand>'),
      relation('generalization', 'admin', 'customer', '  '),
      relation('association', 'customer', 'shop'),
      relation('association', 'shop', 'order', 'x'),
      relation('include', 'pay', 'shop'),
      relation('association', 'customer', 'nowhere', 'y'),
      relation('association', 'nothing', 'pay'),
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'bottom-top',
  spacing: 'spacious',
};

describe('renderUseCaseDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderUseCaseDiagramPlantUml(parseUseCaseDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/shop.puml',
    );
  });

  it('writes every part of a use case diagram as the golden file', async () => {
    await expect(renderUseCaseDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes actors, use cases, systems and the four kinds of relations with labels', () => {
    const lines = body(renderUseCaseDiagramPlantUml(everything));
    expect(lines.join('\n')).toContain(
      [
        'rectangle "Web <U+0022>shop<U+0022>" as n0 {',
        '  usecase "Place <U+003C>order<U+003E>" as n1',
        "  ' description of n2: By card.",
        '  usecase "Pay" as n2',
        '}',
        'actor "Customer" as n3',
        'actor "Bank" as n4 <<system>>',
        "' parent of n5 not shown: shop",
        'actor "Admin" as n5 << <U+0028>x)>>',
        'rectangle "Later" as n6',
      ].join('\n'),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'n3 -- n1',
        'n4 -- n2 : is <U+0022>asked<U+0022>',
        'n1 ..> n2 : <<include>>',
        'n7 ..> n1 : <<extend>> on <U+003C>demand<U+003E>',
        'n5 --|> n3',
        'n3 -- n0',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderUseCaseDiagramPlantUml(everything));
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: bottom-top",
        'top to bottom direction',
        "' description of n0: All of it.",
        "' parent of n7 not shown: gone",
        'usecase "Help" as n7',
        "' association from shop to order with x: one of its ends lies in the other",
        "' include from pay to shop: one of its ends lies in the other",
        "' association from customer to nowhere with y: unknown element",
        "' association from nothing to pay: unknown element",
      ]),
    );
    expect(lines.filter((line) => /^n\d /u.test(line))).toHaveLength(6);
  });

  it('writes no stereotype of only white space, and names of nothing', () => {
    const written = renderUseCaseDiagramPlantUml(
      diagram([element('a', { type: 'actor', name: ' ', stereotype: ' ' })]),
    );
    expect(body(written)).toEqual(['actor "<U+00A0>" as n0']);
  });

  it('writes an empty diagram', () => {
    expect(renderUseCaseDiagramPlantUml(useCaseDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderUseCaseDiagramPlantUml({ ...useCaseDiagramKind.create('A'), direction });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseUseCaseDiagram(sample);
    const exporter = useCaseDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderUseCaseDiagramPlantUml(parsed),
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
        '<<',
        '>>',
        '(',
        ')',
        '{',
        '}',
        '[[',
        ']]',
        ' ..> ',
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
  /^(top to bottom|left to right) direction$/u,
  new RegExp(`^ *(actor|usecase|rectangle) "${TEXT}" as n\\d( << ?${TEXT}>>)?( \\{)?$`, 'u'),
  /^ *\}$/u,
  new RegExp(`^n\\d (--|--\\|>|\\.\\.>) n\\d( : (<<(include|extend)>>)? ?(${TEXT})?)?$`, 'u'),
];

const names = ['name', 'description', 'element', 'stereotype', 'label', 'missing'] as const;
const texts = record(
  {
    name: awkward,
    description: awkward,
    element: awkward,
    stereotype: awkward,
    label: awkward,
    missing: awkward,
  },
  [...names],
);

const build = (t: Record<(typeof names)[number], string>): UseCaseDiagram => ({
  ...diagram(
    [
      element('s', { type: 'system', name: t.element, description: t.description }),
      element('u', { name: t.element, parent: 's' }),
      element('a', { type: 'actor', name: t.element, stereotype: t.stereotype }),
      element('c', { parent: `gone ${t.missing}` }),
    ],
    [
      relation('association', 'a', 'u', t.label),
      relation('include', 'u', 'c', t.label),
      relation('extend', 'u', `gone ${t.missing}`, t.label),
    ],
  ),
  name: t.name,
  description: t.description,
});

describe('use case diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderUseCaseDiagramPlantUml(build(t as Required<typeof t>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(14);
      }),
      RUNS,
    );
  });
});
