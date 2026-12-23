import {
  componentDiagramKind,
  renderComponentDiagramMarkdown,
  type ComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';

const options = { baseName: 'shop' };

const sample: ComponentDiagram = {
  ...componentDiagramKind.create('Shop'),
  description: 'The shop',
  elements: [
    { id: 'b', type: 'package', name: 'Backend', description: 'Server side' },
    { id: 'o', type: 'component', name: 'Orders', stereotype: 'service', parent: 'b' },
    { id: 'p', type: 'interface', name: 'Payments', parent: 'b' },
    { id: 'm', type: 'interface', name: 'Manage', description: 'For staff' },
  ],
  relations: [
    { id: '1', kind: 'requires', from: 'o', to: 'p' },
    { id: '2', kind: 'provides', from: 'o', to: 'm', label: 'REST' },
    { id: '3', kind: 'depends-on', from: 'o', to: 'b', label: 'lives in' },
  ],
};

describe('renderComponentDiagramMarkdown', () => {
  it('writes a page with the picture and the tables', () => {
    expect(renderComponentDiagramMarkdown(sample, options)).toBe(
      `# Shop

The shop

![Shop: 1 component, 2 interfaces and 3 relations in 1 package. In Backend: Orders and Payments. Orders requires Payments. Orders provides Manage. Orders depends on Backend.](shop.svg)

## Packages

| Package | Lies in | Description |
| :-- | :-- | :-- |
| Backend |  | Server side |

## Components

| Component | Stereotype | Lies in | Provides | Requires | Description |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Orders | service | Backend | Manage (REST) | Payments |  |

## Interfaces

| Interface | Lies in | Description |
| :-- | :-- | :-- |
| Payments | Backend |  |
| Manage |  | For staff |

## Dependencies

| From | To | Label |
| :-- | :-- | :-- |
| Orders | Backend | lives in |
`,
    );
  });

  it('says so when there is nothing to list', () => {
    const page = renderComponentDiagramMarkdown(componentDiagramKind.create('A'), options);
    expect(page.match(/None\./g)).toHaveLength(4);
    expect(page).not.toContain('## Other relations');
  });

  it('escapes special characters', () => {
    const name = 'a|b *c* <d> [e](f) #\ng';
    const escaped = 'a\\|b \\*c\\* \\<d\\> \\[e\\](f) \\# g';
    const page = renderComponentDiagramMarkdown(
      {
        ...componentDiagramKind.create(name),
        elements: [
          { id: 'p', type: 'package', name, description: name },
          { id: 'c', type: 'component', name, stereotype: name, description: name, parent: 'p' },
          { id: 'i', type: 'interface', name },
        ],
        relations: [
          { id: '1', kind: 'requires', from: 'c', to: 'i', label: name },
          { id: '2', kind: 'depends-on', from: 'c', to: 'p', label: name },
        ],
      },
      options,
    );
    expect(page).toContain(`| ${escaped} |  | ${escaped} |`);
    expect(page).toContain(
      `| ${escaped} | ${escaped} | ${escaped} |  | ${escaped} (${escaped}) | ${escaped} |`,
    );
    expect(page).toContain(`| ${escaped} | ${escaped} | ${escaped} |`);
  });

  it('keeps relations that are not from a component to an interface, and marks the unknown', () => {
    const page = renderComponentDiagramMarkdown(
      {
        ...sample,
        relations: [
          { id: '1', kind: 'provides', from: 'b', to: 'p' },
          { id: '2', kind: 'requires', from: 'o', to: 'b', label: 'x' },
          { id: '3', kind: 'requires', from: 'o', to: 'no_one' },
          { id: '4', kind: 'depends-on', from: 'gone', to: 'o' },
        ],
      },
      options,
    );
    expect(page).toContain('|  | no\\_one (unknown) |  |');
    expect(page).toContain('| gone (unknown) | Orders |  |');
    expect(page).toContain(
      '## Other relations\n\n| From | Kind | To | Label |\n| :-- | :-- | :-- | :-- |\n' +
        '| Backend | provides | Payments |  |\n| Orders | requires | Backend | x |\n',
    );
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = componentDiagramKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(sample, options)).toEqual([
      {
        name: 'shop.md',
        mediaType: 'text/markdown',
        content: renderComponentDiagramMarkdown(sample, options),
      },
    ]);
  });
});
