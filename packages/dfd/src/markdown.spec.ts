import {
  dataFlowDiagramKind,
  renderDataFlowDiagramMarkdown,
  serializeDataFlowDiagramJson,
} from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';
import { AWKWARD, diagram, filledWith, nested } from './testing-diagrams-export';

describe('renderDataFlowDiagramMarkdown', () => {
  it('lists the elements by type, all flows and those across trust boundaries', () => {
    expect(renderDataFlowDiagramMarkdown(nested)).toBe(`# Shop

Sells goods.

## External entities

| Name | Boundary | Description |
| :-- | :-- | :-- |
| Customer |  |  |

## Processes

| Name | Boundary | Description |
| :-- | :-- | :-- |
| Web | Cloud | Serves pages. |
| Report | Data zone |  |

## Data stores

| Name | Boundary | Description |
| :-- | :-- | :-- |
| Orders | Data zone |  |

## Trust boundaries

| Name | Boundary | Description |
| :-- | :-- | :-- |
| Cloud |  |  |
| Data zone | Cloud |  |

## Flows

| From | To | Text | Protocol |
| :-- | :-- | :-- | :-- |
| Customer | Web | cart | HTTPS |
| Web | Orders | order |  |
| Orders | Report |  |  |
| Report | Customer |  | SMTP |

## Flows across trust boundaries

| From | To | Text | Protocol | Boundaries crossed |
| :-- | :-- | :-- | :-- | :-- |
| Customer | Web | cart | HTTPS | Cloud |
| Web | Orders | order |  | Data zone |
| Report | Customer |  | SMTP | Data zone, Cloud |
`);
  });

  it('says that no flow crosses a boundary', () => {
    const page = renderDataFlowDiagramMarkdown(diagram([]));
    expect(page).toContain('## Flows\n\nNone.\n');
    expect(
      page.endsWith('## Flows across trust boundaries\n\nNo flow crosses a trust boundary.\n'),
    ).toBe(true);
  });

  it('marks what names no element or no boundary', () => {
    const page = renderDataFlowDiagramMarkdown(
      diagram(
        [
          { id: 'p', type: 'process', name: 'P', parent: 'gone' },
          { id: 'q', type: 'process', name: 'Q', parent: 'p' },
        ],
        [{ id: 'f', from: 'p', to: 'lost' }],
      ),
    );
    expect(page).toContain('| P | gone (unknown) |  |');
    expect(page).toContain('| Q | P (not a boundary) |  |');
    expect(page).toContain('| P | lost (unknown) |  |  |');
  });

  it.each(AWKWARD)('is not broken by the text %j', (value) => {
    const lines = renderDataFlowDiagramMarkdown(filledWith(value)).split('\n');
    // The name and the six sections.
    expect(lines.filter((line) => line.startsWith('#'))).toHaveLength(7);
    // Each row has the cells of its head, counted by the bars that are not escaped.
    const rows = lines.filter((line) => line.startsWith('|'));
    const cells = rows.map((line) => line.replace(/\\./g, '').split('|').length - 2);
    // Four tables of one element, three flows, two of them across the boundary.
    expect(cells).toEqual([
      ...Array<number>(4 * 3).fill(3),
      ...Array<number>(5).fill(4),
      ...Array<number>(3).fill(5),
    ]);
    expect(lines.join('\n')).not.toMatch(/(?<!\\)<[a-z]/);
  });
});

describe('the Markdown and JSON exporters', () => {
  const exported = (id: string) =>
    dataFlowDiagramKind.exporters.find((e) => e.id === id)?.export(nested, { baseName: 'shop' });

  it('writes <name>.md', async () => {
    expect(await exported('markdown')).toEqual([
      {
        name: 'shop.md',
        mediaType: 'text/markdown',
        content: renderDataFlowDiagramMarkdown(nested),
      },
    ]);
  });

  it('writes <name>.dfd.json', async () => {
    expect(await exported('json')).toEqual([
      {
        name: 'shop.dfd.json',
        mediaType: 'application/json',
        content: serializeDataFlowDiagramJson(nested),
      },
    ]);
  });
});
