import {
  type C4Diagram,
  c4DiagramKind,
  renderC4DiagramMarkdown,
  serializeC4DiagramJson,
} from '@gravionlabs/cartouche-c4';
import { describe, expect, it } from 'vitest';

const sample: C4Diagram = {
  ...c4DiagramKind.create('Shop'),
  description: 'Sells goods.',
  elements: [
    { id: 'customer', type: 'person', name: 'Customer', external: true },
    { id: 'shop', type: 'boundary', name: 'Shop' },
    {
      id: 'db',
      type: 'container',
      name: 'Database',
      technology: 'PostgreSQL',
      shape: 'database',
      description: 'Orders.',
      parent: 'shop',
    },
  ],
  relations: [
    { id: '1', from: 'customer', to: 'db', text: 'Reads orders', technology: 'SQL' },
    { id: '2', from: 'db', to: 'gone' },
  ],
};

describe('renderC4DiagramMarkdown', () => {
  it('writes a table of the elements and the relations as sentences', () => {
    expect(renderC4DiagramMarkdown(sample)).toBe(`# Shop

Sells goods.

## Elements

| Name | Type | Technology | External | Boundary | Description |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Customer | person |  | yes |  |  |
| Shop | boundary |  | no |  |  |
| Database | container (database) | PostgreSQL | no | Shop | Orders. |

## Relations

- Customer uses Database: Reads orders (SQL).
- Database uses gone (unknown).
`);
  });

  it('writes an empty diagram', () => {
    expect(renderC4DiagramMarkdown(c4DiagramKind.create('A'))).toBe(
      '# A\n\n## Elements\n\nNone.\n\n## Relations\n\nNone.\n',
    );
  });

  it.each(['a|b', '# x', '- x', '1. x', '<b>', '[a](b)', 'two\nlines', '```', '**x**'])(
    'is not broken by the text %j',
    (value) => {
      const page = renderC4DiagramMarkdown({
        ...c4DiagramKind.create(value),
        description: value,
        elements: [
          { id: 'a', type: 'container', name: value, technology: value, description: value },
        ],
        relations: [{ id: 'r', from: 'a', to: 'a', text: value, technology: value }],
      });
      const lines = page.split('\n');
      const row = lines.find((line) => line.startsWith('|') && line.includes('container'))!;
      // Six cells: seven bars that are not escaped.
      expect(row.replace(/\\./g, '').split('|')).toHaveLength(8);
      expect(lines.filter((line) => line.startsWith('#'))).toHaveLength(3);
      const item = lines.find((line) => line.includes(' uses '))!;
      expect(item).toMatch(/^- (?![-+#>] |\d+[.)] |```)/);
      expect(page).not.toMatch(/(?<!\\)<b>/);
      expect(page).not.toMatch(/(?<!\\)\[a(?<!\\)\]\(/);
    },
  );
});

describe('the Markdown and JSON exporters', () => {
  const exported = (id: string) =>
    c4DiagramKind.exporters.find((e) => e.id === id)?.export(sample, { baseName: 'shop' });

  it('writes <name>.md', async () => {
    expect(await exported('markdown')).toEqual([
      { name: 'shop.md', mediaType: 'text/markdown', content: renderC4DiagramMarkdown(sample) },
    ]);
  });

  it('writes <name>.c4.json', async () => {
    expect(await exported('json')).toEqual([
      {
        name: 'shop.c4.json',
        mediaType: 'application/json',
        content: serializeC4DiagramJson(sample),
      },
    ]);
  });
});

describe('renderC4DiagramMarkdown with notes', () => {
  it('names a relation without a text by its sentence', () => {
    const page = renderC4DiagramMarkdown({
      ...sample,
      annotations: [{ id: 'n', type: 'note', text: 'Old', to: '2' }],
    });

    expect(page).toContain('| Old | Database uses gone (unknown) |');
  });
});
