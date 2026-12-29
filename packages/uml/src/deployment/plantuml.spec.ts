import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  type DeploymentElement,
  type DeploymentRelation,
  parseDeploymentDiagram,
  renderDeploymentDiagramPlantUml,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import sample from '../../../../testdata/deployment-diagram/shop.uml.yaml?raw';
import { nonEmpty, record, RUNS } from '../testing-arbitraries';

function diagram(
  elements: DeploymentElement[],
  relations: DeploymentRelation[] = [],
): DeploymentDiagram {
  return { ...deploymentDiagramKind.create('A'), elements, relations };
}
const element = (id: string, more: Partial<DeploymentElement> = {}): DeploymentElement => ({
  id,
  type: 'node',
  name: id,
  ...more,
});

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Everything a deployment diagram can hold, and what PlantUML cannot show. */
const everything: DeploymentDiagram = {
  ...diagram(
    [
      element('cluster', {
        name: 'Cluster',
        stereotype: 'execution environment',
        description: 'Three\nreplicas.',
      }),
      element('worker', { name: 'Worker "v2"', stereotype: '(x) <y>', parent: 'cluster' }),
      element('jar', { type: 'artifact', name: 'orders<T>.jar', parent: 'worker', color: 'red' }),
      element('conf', { type: 'artifact', name: 'orders.yaml', parent: 'worker' }),
      element('db', { name: 'Database', stereotype: 'device' }),
      element('lost', { name: 'Lost', parent: 'gone' }),
      element('under', { name: 'Under', parent: 'jar' }),
      element('self', { name: 'Self', parent: 'self' }),
    ],
    [
      { id: '1', kind: 'communication-path', from: 'worker', to: 'db', label: 'TCP "5432"' },
      { id: '2', kind: 'depends-on', from: 'jar', to: 'conf', label: 'reads' },
      { id: '3', kind: 'communication-path', from: 'db', to: 'lost', label: '  ' },
      { id: '4', kind: 'communication-path', from: 'worker', to: 'cluster' },
      { id: '5', kind: 'depends-on', from: 'jar', to: 'nowhere', label: 'x' },
      { id: '6', kind: 'communication-path', from: 'nothing', to: 'db' },
    ],
  ),
  name: 'Every "feature"',
  description: 'What the writer\nknows.',
  direction: 'right-left',
  spacing: 'spacious',
};

describe('renderDeploymentDiagramPlantUml', () => {
  it('writes the sample as the golden file', async () => {
    await expect(
      renderDeploymentDiagramPlantUml(parseDeploymentDiagram(sample)),
    ).toMatchFileSnapshot('__snapshots__/shop.puml');
  });

  it('writes every part of a deployment diagram as the golden file', async () => {
    await expect(renderDeploymentDiagramPlantUml(everything)).toMatchFileSnapshot(
      '__snapshots__/everything.puml',
    );
  });

  it('writes nodes with others inside, artifacts, stereotypes and both kinds of lines', () => {
    const lines = body(renderDeploymentDiagramPlantUml(everything));
    expect(lines.join('\n')).toContain(
      [
        'node "Cluster" as n0 <<execution environment>> {',
        '  node "Worker <U+0022>v2<U+0022>" as n1 << <U+0028>x) <U+003C>y<U+003E>>> {',
        '    artifact "orders<U+003C>T<U+003E>.jar" as n2',
        '    artifact "orders.yaml" as n3',
        '  }',
        '}',
        'node "Database" as n4 <<device>>',
      ].join('\n'),
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'n1 -- n4 : TCP <U+0022>5432<U+0022>',
        'n2 ..> n3 : reads',
        'n4 -- n5',
        'n1 -- n0',
      ]),
    );
  });

  it('writes what PlantUML cannot show as comments', () => {
    const lines = body(renderDeploymentDiagramPlantUml(everything));
    expect(lines).toEqual(
      expect.arrayContaining([
        "' description: What the writer knows.",
        "' direction: right-left",
        'left to right direction',
        "' description of n0: Three replicas.",
        "' parent of n5 not shown: gone",
        'node "Lost" as n5',
        "' parent of n6 not shown: jar",
        'node "Under" as n6',
        "' parent of n7 not shown: self",
        "' depends-on from jar to nowhere with x: unknown element",
        "' communication-path from nothing to db: unknown element",
      ]),
    );
  });

  it('writes elements whose parents form a circle outside every block', () => {
    const written = renderDeploymentDiagramPlantUml(
      diagram([element('a', { parent: 'b' }), element('b', { parent: 'a' })]),
    );
    expect(body(written)).toEqual([
      "' parent of n0 not shown: b",
      'node "a" as n0',
      "' parent of n1 not shown: a",
      'node "b" as n1',
    ]);
  });

  it('writes no stereotype of only white space or of an artifact, and names of nothing', () => {
    const written = renderDeploymentDiagramPlantUml(
      diagram([
        element('a', { name: ' ', stereotype: ' ' }),
        element('b', { type: 'artifact', stereotype: 'device' }),
      ]),
    );
    expect(body(written)).toEqual(['node "<U+00A0>" as n0', 'artifact "b" as n1']);
  });

  it('writes an empty diagram', () => {
    expect(renderDeploymentDiagramPlantUml(deploymentDiagramKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it.each([
    ['top-bottom', ['top to bottom direction']],
    ['left-right', ['left to right direction']],
    ['bottom-top', ["' direction: bottom-top", 'top to bottom direction']],
    ['right-left', ["' direction: right-left", 'left to right direction']],
  ] as const)('writes the direction %s', (direction, expected) => {
    const written = renderDeploymentDiagramPlantUml({
      ...deploymentDiagramKind.create('A'),
      direction,
    });
    expect(body(written)).toEqual(expected);
  });

  it('is the content of the PlantUML exporter', async () => {
    const parsed = parseDeploymentDiagram(sample);
    const exporter = deploymentDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(parsed, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderDeploymentDiagramPlantUml(parsed),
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
        ' -- ',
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
  new RegExp(`^ *(node|artifact) "${TEXT}" as n\\d( << ?${TEXT}>>)?( \\{)?$`, 'u'),
  /^ *\}$/u,
  new RegExp(`^n\\d (--|\\.\\.>) n\\d( : ${TEXT})?$`, 'u'),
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

const build = (t: Record<(typeof names)[number], string>): DeploymentDiagram => ({
  ...diagram(
    [
      element('a', { name: t.element, stereotype: t.stereotype, description: t.description }),
      element('b', { type: 'artifact', name: t.element, parent: 'a' }),
      element('c', { parent: `gone ${t.missing}` }),
      element('d', { parent: 'e' }),
      element('e', { parent: 'd' }),
    ],
    [
      { id: 't', kind: 'communication-path', from: 'a', to: 'c', label: t.label },
      { id: 'u', kind: 'depends-on', from: 'b', to: `gone ${t.missing}`, label: t.label },
    ],
  ),
  name: t.name,
  description: t.description,
});

describe('deployment diagram PlantUML, property-based', () => {
  it('keeps every text in its place', () => {
    fc.assert(
      fc.property(texts, (t) => {
        const written = renderDeploymentDiagramPlantUml(build(t as Required<typeof t>));
        const lines = written.slice(0, -1).split('\n');
        expect(lines.filter((line) => !LINES.some((pattern) => pattern.test(line)))).toEqual([]);
        expect(lines).toHaveLength(16);
      }),
      RUNS,
    );
  });
});
