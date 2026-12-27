import {
  type ComponentDiagram,
  type ComponentElement,
  type ComponentRelation,
  componentDiagramKind,
  parseComponentDiagram,
  renderComponentDiagramPlantUml,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../testdata/component-diagram/shop.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

function diagram(
  elements: ComponentElement[],
  relations: ComponentRelation[] = [],
): ComponentDiagram {
  return { ...componentDiagramKind.create('A'), elements, relations };
}
const element = (id: string, more: Partial<ComponentElement> = {}): ComponentElement => ({
  id,
  type: 'component',
  name: id,
  ...more,
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a component diagram can hold, and what PlantUML cannot show. */
const everything: ComponentDiagram = {
  ...diagram(
    [
      element('back', { type: 'package', name: 'Backend', description: 'All\nof it.' }),
      element('orders', { name: 'Orders "v2"', stereotype: 'service', parent: 'back' }),
      element('cart', { name: 'Cart<T>', stereotype: '(x) <y>', parent: 'orders', color: 'red' }),
      element('api', { type: 'interface', name: 'Ordering', parent: 'back' }),
      element('empty', { type: 'package', name: 'Later' }),
      element('deep', { type: 'package', name: 'Deep', parent: 'back' }),
      element('store', { name: 'Store', parent: 'gone' }),
      element('under', { name: 'Under', parent: 'api' }),
      element('self', { name: 'Self', parent: 'self' }),
    ],
    [
      { id: '1', kind: 'provides', from: 'orders', to: 'api' },
      { id: '2', kind: 'requires', from: 'store', to: 'api', label: 'places "orders"' },
      { id: '3', kind: 'depends-on', from: 'cart', to: 'store', label: 'saves' },
      { id: '4', kind: 'depends-on', from: 'orders', to: 'empty', label: '  ' },
      { id: '5', kind: 'depends-on', from: 'cart', to: 'back' },
      { id: '6', kind: 'depends-on', from: 'cart', to: 'nowhere', label: 'x' },
      { id: '7', kind: 'requires', from: 'nothing', to: 'api' },
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'right-left',
  spacing: 'spacious',
};

describe('renderComponentDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(renderComponentDiagramPlantUml(parseComponentDiagram(sample))).toMatchFileSnapshot(
      '__snapshots__/shop.puml',
    );
  });

  it('writes every part of a component diagram as the golden file', async () => {
    await expect(renderComponentDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes elements inside one another, stereotypes and the relations with labels', () => {
    const lines = body(renderComponentDiagramPlantUml(everything));
    expect(lines.join('\n')).toContain(
      [
        'component "Orders <U+0022>v2<U+0022>" as n1 <<service>> {',
        '    component "Cart<U+003C>T<U+003E>" as n2 << <U+0028>x) <U+003C>y<U+003E>>>',
        '  }',
        '  interface "Ordering" as n3',
        '  folder "Deep" as n5',
        '}',
        'folder "Later" as n4',
      ].join('\n'),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'package "Backend" as n0 {',
        'n1 -- n3',
        'n6 --( n3 : places <U+0022>orders<U+0022>',
        'n2 ..> n6 : saves',
        'n1 ..> n4',
        'n2 ..> n0',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderComponentDiagramPlantUml(everything));
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: right-left",
        'left to right direction',
        "' description of n0: All of it.",
        "' parent of n6 not shown: gone",
        'component "Store" as n6',
        "' parent of n7 not shown: api",
        "' parent of n8 not shown: self",
        "' depends-on from cart to nowhere with x: unknown element",
        "' requires from nothing to api: unknown element",
      ]),
    );
    expect(lines.filter((line) => /^n\d /u.test(line))).toHaveLength(5);
  });

  it('writes elements whose parents form a circle outside every block', () => {
    const written = renderComponentDiagramPlantUml(
      diagram([element('a', { parent: 'b' }), element('b', { parent: 'a' })]),
    );
    expect(body(written)).toEqual([
      "' parent of n0 not shown: b",
      'component "a" as n0',
      "' parent of n1 not shown: a",
      'component "b" as n1',
    ]);
  });

  it('writes no stereotype of only white space, and names of nothing', () => {
    const written = renderComponentDiagramPlantUml(
      diagram([element('a', { name: ' ', stereotype: ' ' })]),
    );
    expect(body(written)).toEqual(['component "<U+00A0>" as n0']);
  });

  it('writes an empty diagram', () => {
    expect(renderComponentDiagramPlantUml(componentDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderComponentDiagramPlantUml({
      ...componentDiagramKind.create('A'),
      direction,
    });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseComponentDiagram(sample);
    const exporter = componentDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderComponentDiagramPlantUml(parsed),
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
        ' --( ',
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
  new RegExp(
    `^ *(component|interface|package|folder) "${TEXT}" as n\\d( << ?${TEXT}>>)?( \\{)?$`,
    'u',
  ),
  /^ *\}$/u,
  new RegExp(`^n\\d (--|--\\(|\\.\\.>) n\\d( : ${TEXT})?$`, 'u'),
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

const build = (t: Record<(typeof names)[number], string>): ComponentDiagram => ({
  ...diagram(
    [
      element('a', { type: 'package', name: t.element, description: t.description }),
      element('b', { name: t.element, stereotype: t.stereotype, parent: 'a' }),
      element('i', { type: 'interface', name: t.element }),
      element('c', { parent: `gone ${t.missing}` }),
    ],
    [
      { id: 't', kind: 'requires', from: 'b', to: 'i', label: t.label },
      { id: 'u', kind: 'depends-on', from: 'b', to: `gone ${t.missing}`, label: t.label },
    ],
  ),
  name: t.name,
  description: t.description,
});

describe('component diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderComponentDiagramPlantUml(build(t as Required<typeof t>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(13);
      }),
      RUNS,
    );
  });
});
