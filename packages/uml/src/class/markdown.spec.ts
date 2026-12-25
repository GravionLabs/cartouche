import {
  classDiagramKind,
  parseClassDiagram,
  renderClassDiagramMarkdown,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

const options = { baseName: 'orders' };

describe('renderClassDiagramMarkdown', () => {
  it('writes a page with the picture, the classes and the relations', () => {
    const page = renderClassDiagramMarkdown(parseClassDiagram(sample), options);
    expect(page).toMatch(/^# Order domain\n\nOrders and their payment, in three layers\.\n\n/);
    expect(page).toContain(
      '\n![Order domain: 7 classes and 6 relations in 3 packages.](orders.svg)\n',
    );
    expect(page).toContain(
      '| Order | Domain |  | - status: OrderStatus<br>- total: Money |' +
        ' + addLine(productId: string, quantity: number): void<br>+ checkout(): void |' +
        ' Aggregate root |',
    );
    expect(page).toContain('| AggregateRoot (abstract) | Domain |');
    expect(page).toContain('| Order | composition | OrderLine | lines | 1 | 1..\\* |');
  });

  it('has a column for navigability only when a relation says it', () => {
    const diagram = parseClassDiagram(sample);
    expect(renderClassDiagramMarkdown(diagram, options)).not.toContain('Navigable');
    const [first, ...rest] = diagram.relations;
    const page = renderClassDiagramMarkdown(
      { ...diagram, relations: [{ ...first!, navigable: 'both' }, ...rest] },
      options,
    );
    expect(page).toContain('| From | Relation | To | Navigable | Label |');
    expect(page).toMatch(/\| both \|/);
  });

  it('says so when there is nothing to list', () => {
    expect(renderClassDiagramMarkdown(classDiagramKind.create('A'), options)).toBe(
      '# A\n\n![A: An empty class diagram.](orders.svg)\n\n## Classes\n\nNone.\n\n## Relations\n\nNone.\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderClassDiagramMarkdown(
      {
        ...classDiagramKind.create(name),
        description: '- not a list\n1. nor this\n\n=== <script>',
        classes: [{ id: 'c', name, attributes: [], methods: [], notes: [name] }],
        relations: [{ id: 'r', kind: 'association', from: 'c', to: 'c', label: name }],
      },
      { baseName: 'my orders (v2)#1' },
    );
    expect(page).toContain(`# ${escaped}\n`);
    expect(page).toContain('\\- not a list\n1\\. nor this\n\n\\=== \\<script\\>\n');
    expect(page).toContain(
      `![${escaped}: 1 class and 1 relation.](my%20orders%20%28v2%29%231.svg)`,
    );
    expect(page).toContain(`| ${escaped} |  |  |  |  | ${escaped} |`);
    expect(page).toContain(`| ${escaped} | association | ${escaped} | ${escaped} |  |  |`);
  });

  it('marks an unknown class and package', () => {
    const page = renderClassDiagramMarkdown(
      {
        ...classDiagramKind.create('A'),
        classes: [{ id: 'c', name: 'C', package: 'no_package', attributes: [], methods: [] }],
        relations: [{ id: 'r', kind: 'dependency', from: 'c', to: 'gone' }],
      },
      options,
    );
    expect(page).toContain('| C | no\\_package (unknown) |');
    expect(page).toContain('| C | dependency | gone (unknown) |');
  });

  it('is the content of the Markdown exporter, which writes no picture', async () => {
    const diagram = parseClassDiagram(sample);
    const exporter = classDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(diagram, options)).toEqual([
      {
        name: 'orders.md',
        mediaType: 'text/markdown',
        content: renderClassDiagramMarkdown(diagram, options),
      },
    ]);
  });
});

describe('static and abstract members in Markdown', () => {
  it('follows each member with its words', () => {
    const page = renderClassDiagramMarkdown(
      {
        ...classDiagramKind.create('A'),
        classes: [
          {
            id: 'a',
            name: 'A',
            attributes: [{ visibility: '-', static: true, name: 'count', type: 'int' }],
            methods: [
              { visibility: '+', abstract: true, name: 'run', params: '', returns: '' },
              {
                visibility: '+',
                static: true,
                abstract: true,
                name: 'make',
                params: '',
                returns: 'A',
              },
            ],
          },
        ],
      },
      options,
    );
    expect(page).toContain(
      '| - count: int (static) | + run() (abstract)<br>+ make(): A (static, abstract) |',
    );
  });
});
