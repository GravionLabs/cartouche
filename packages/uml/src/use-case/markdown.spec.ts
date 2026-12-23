import {
  renderUseCaseDiagramMarkdown,
  useCaseDiagramKind,
  type UseCaseDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'shop' };

const sample: UseCaseDiagram = {
  ...useCaseDiagramKind.create('Shop'),
  description: 'The shop',
  elements: [
    { id: 'm', type: 'actor', name: 'Member' },
    { id: 'b', type: 'actor', name: 'Bank', stereotype: 'system', description: 'Takes money' },
    { id: 's', type: 'system', name: 'Web shop', description: 'Online' },
    { id: 'o', type: 'use-case', name: 'Order', parent: 's', description: 'Buy things' },
    { id: 'p', type: 'use-case', name: 'Pay', parent: 's' },
    { id: 'h', type: 'use-case', name: 'Help' },
  ],
  relations: [
    { id: '1', kind: 'association', from: 'm', to: 'o' },
    { id: '2', kind: 'association', from: 'p', to: 'b', label: 'by card' },
    { id: '3', kind: 'include', from: 'o', to: 'p' },
    { id: '4', kind: 'extend', from: 'h', to: 'o', label: 'stuck' },
    { id: '5', kind: 'generalization', from: 'b', to: 'm' },
  ],
};

describe('renderUseCaseDiagramMarkdown', () => {
  it('writes a page with the picture, the tables and the list', () => {
    const page = renderUseCaseDiagramMarkdown(sample, options);
    expect(page.replace(/^!\[.*\]\(shop\.svg\)$/m, '![picture](shop.svg)')).toBe(
      `# Shop

The shop

![picture](shop.svg)

## Actors

| Actor | Stereotype | Takes part in | Description |
| :-- | :-- | :-- | :-- |
| Member |  | Order |  |
| Bank | system | Pay (by card) | Takes money |

## Use cases

### Web shop

Online

| Use case | Includes | Extends | Description |
| :-- | :-- | :-- | :-- |
| Order | Pay |  | Buy things |
| Pay |  |  |  |

### In no system

| Use case | Includes | Extends | Description |
| :-- | :-- | :-- | :-- |
| Help |  | Order (stuck) |  |

## Generalizations

- Bank is a Member
`,
    );
  });

  it('says so when there is nothing to list', () => {
    const page = renderUseCaseDiagramMarkdown(useCaseDiagramKind.create('A'), options);
    expect(page.match(/None\./g)).toHaveLength(3);
    expect(page).not.toContain('## Other relations');
  });

  it('keeps the relations that no table shows, and marks the unknown', () => {
    const page = renderUseCaseDiagramMarkdown(
      {
        ...sample,
        relations: [
          { id: '1', kind: 'association', from: 'm', to: 'b' },
          { id: '2', kind: 'include', from: 'm', to: 'p', label: 'x' },
          { id: '3', kind: 'association', from: 'm', to: 'no_one' },
          { id: '4', kind: 'generalization', from: 'gone', to: 'm' },
        ],
      },
      options,
    );
    expect(page).toContain('| Member |  | no\\_one (unknown) |  |');
    expect(page).toContain('- gone (unknown) is a Member');
    expect(page).toContain(
      '## Other relations\n\n| From | Kind | To | Label |\n| :-- | :-- | :-- | :-- |\n' +
        '| Member | association | Bank |  |\n| Member | include | Pay | x |\n',
    );
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderUseCaseDiagramMarkdown(
      {
        ...useCaseDiagramKind.create(name),
        elements: [
          { id: 's', type: 'system', name, description: name },
          { id: 'u', type: 'use-case', name, description: name, parent: 's' },
          { id: 'a', type: 'actor', name, stereotype: name, description: name },
        ],
        relations: [
          { id: '1', kind: 'association', from: 'a', to: 'u', label: name },
          { id: '2', kind: 'generalization', from: 'a', to: 'a', label: name },
        ],
      },
      options,
    );
    expect(page).toContain(`| ${escaped} | ${escaped} | ${escaped} (${escaped}) | ${escaped} |`);
    expect(page).toContain(`### ${escaped}\n\na\\|b`);
    expect(page).toContain(`| ${escaped} |  |  | ${escaped} |`);
    expect(page).toContain(`- ${escaped} is a ${escaped} (${escaped})`);
  });

  it.each(['- item', '1. item', '+ x', '= y', '# z'])(
    'starts no list or heading within an item with the name %j',
    (name) => {
      const page = renderUseCaseDiagramMarkdown(
        {
          ...useCaseDiagramKind.create('A'),
          elements: [{ id: 'a', type: 'actor', name }],
          relations: [{ id: '1', kind: 'generalization', from: 'a', to: 'a' }],
        },
        options,
      );
      expect(page).not.toContain(`- ${name}`);
      expect(page).toMatch(/^- .*\\.* is a /m);
    },
  );

  it('is the content of the Markdown exporter', async () => {
    const exporter = useCaseDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'shop.md',
        mediaType: 'text/markdown',
        content: renderUseCaseDiagramMarkdown(sample, options),
      },
    ]);
  });
});
