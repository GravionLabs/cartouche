import { erDiagramKind, parseErDiagram, renderErDiagramMarkdown } from '@gravionlabs/cartouche-er';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'shop' };

const sample = parseErDiagram(`
kind: er-diagram
version: 1
name: Shop
entities:
  - id: c
    name: Customer
    description: Who buys.
    attributes:
      - { name: id, type: uuid, key: true }
      - { name: phone, unique: true, optional: true }
  - id: o
    name: Order
relationships:
  - id: r
    from: c
    to: o
    label: places
    cardinality: { from: one, to: zero-or-many }
  - id: s
    from: o
    to: gone
    identifying: true
    cardinality: { from: many, to: zero-or-one }
`);

describe('renderErDiagramMarkdown', () => {
  it('writes a table per entity and the relationships as sentences', () => {
    expect(renderErDiagramMarkdown(sample, options)).toBe(
      [
        '# Shop',
        '![Shop: 2 entities and 1 relationship.](shop.svg)',
        '## Entities',
        '### Customer',
        'Who buys.',
        '| Attribute | Type | Keys | Optional |\n| :-- | :-- | :-- | :-- |\n' +
          '| id | uuid | PK |  |\n| phone |  | UK | yes |',
        '### Order',
        'None.',
        '## Relationships',
        '- Exactly one Customer relates to zero or more Order, labeled “places”.\n' +
          '- One or more Order relates to zero or one gone (unknown) (identifying).',
      ].join('\n\n') + '\n',
    );
  });

  it('says so when there is nothing to list', () => {
    expect(renderErDiagramMarkdown(erDiagramKind.create('A'), options)).toBe(
      '# A\n\n![A: An empty entity-relationship diagram.](shop.svg)\n\n' +
        '## Entities\n\nNone.\n\n## Relationships\n\nNone.\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderErDiagramMarkdown(
      {
        ...erDiagramKind.create(name),
        entities: [{ id: 'a', name, description: '- no list', attributes: [{ name, type: name }] }],
        relationships: [
          { id: 'r', from: 'a', to: 'a', label: name, cardinality: { from: 'one', to: 'one' } },
        ],
      },
      options,
    );
    expect(page).toContain(`### ${escaped}\n\n\\- no list\n\n`);
    expect(page).toContain(`| ${escaped} | ${escaped} |  |  |`);
    expect(page).toContain(
      `- Exactly one ${escaped} relates to exactly one ${escaped}, labeled “${escaped}”.`,
    );
  });

  it('is the content of the Markdown exporter, which writes no picture', async () => {
    const exporter = erDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'shop.md',
        mediaType: 'text/markdown',
        content: renderErDiagramMarkdown(sample, options),
      },
    ]);
  });
});
