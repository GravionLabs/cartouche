import { flowchartKind, renderFlowchartMarkdown } from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { everything } from './testing-diagrams-export';
import { order } from './testing-diagrams-order';

describe('renderFlowchartMarkdown', () => {
  it.each([
    ['order', order],
    ['everything', everything],
  ])('writes %s as the golden file', async (name, flowchart) => {
    await expect(renderFlowchartMarkdown(flowchart, name)).toMatchFileSnapshot(
      `__snapshots__/${name}.md`,
    );
  });

  it('shows the picture and lists nodes and lines', () => {
    const written = renderFlowchartMarkdown(order, 'my order (1)');
    expect(written).toContain(
      '![Order: 5 nodes and 4 lines in 2 groups.](my%20order%20%281%29.svg)',
    );
    expect(written).toContain('| Text | Shape | Group |');
    expect(written).toContain('| Pack the goods | process | Shelf |');
    expect(written).toContain('| Warehouse | group |  |');
    expect(written).toContain('| From | To | Text | Style | Arrow |');
    expect(written).toContain('| Pack the goods | Stock |  | dotted | both |');
  });

  it('marks what names nothing or no group', () => {
    const written = renderFlowchartMarkdown(everything, 'all');
    expect(written).toContain('| astray | process | process (no group) |');
    expect(written).toContain('| lost | process | gone (unknown) |');
    expect(written).toContain('| circle | gone (unknown) | away | solid | end |');
  });

  it('writes an empty flowchart', () => {
    expect(renderFlowchartMarkdown(flowchartKind.create('A'), 'a')).toBe(
      '# A\n\n![A: An empty flowchart.](a.svg)\n\n## Nodes\n\nNone.\n\n## Lines\n\nNone.\n',
    );
  });

  it('is the content of the Markdown exporter', async () => {
    const exporter = flowchartKind.exporters.find((e) => e.id === 'markdown');
    expect(await exporter?.export(order, { baseName: 'order' })).toEqual([
      {
        name: 'order.md',
        mediaType: 'text/markdown',
        content: renderFlowchartMarkdown(order, 'order'),
      },
    ]);
  });
});
