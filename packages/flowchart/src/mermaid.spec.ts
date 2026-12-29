// @vitest-environment jsdom
import { flowchartKind, renderFlowchartMermaid } from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { everything } from './testing-diagrams-export';
import { order } from './testing-diagrams-order';
import { read } from './testing-mermaid';

const SPECIAL =
  'a "b" \'c\' <d> & #e; #quot; `f` \\g ~h~ *i* $j$ %% {k} (l) [m]: n; o | p / q __init__ _x_';

describe('renderFlowchartMermaid', () => {
  it.each([
    ['order', order],
    ['everything', everything],
  ])('writes %s as the golden file, which Mermaid reads', async (name, flowchart) => {
    const written = renderFlowchartMermaid(flowchart);
    await expect(written).toMatchFileSnapshot(`__snapshots__/${name}.mmd`);
    await read(written);
  });

  it('shows shapes, groups in groups, line styles, arrows and texts', async () => {
    const { direction, nodes, edges } = await read(renderFlowchartMermaid(everything));
    expect(direction).toBe('RL');
    expect([...Array(7).keys()].map((i) => nodes.get(`n${i}`)!.shape)).toEqual([
      'squareRect',
      'diamond',
      'stadium',
      'lean_right',
      'cylinder',
      'subroutine',
      'circle',
    ]);
    expect(nodes.get('n8')).toMatchObject({ group: true, parent: 'n7' });
    expect(nodes.get('n9')).toMatchObject({ label: 'deep "step"', parent: 'n8' });
    expect(edges.slice(0, 9).map((e) => [e.label, e.thickness, e.start, e.end])).toEqual(
      [
        ['solid', 'normal'],
        ['dotted', 'dotted'],
        ['thick', 'thick'],
      ].flatMap(([style, stroke]) => [
        [`${style} end`, stroke, 'none', 'arrow_point'],
        [`${style} both`, stroke, 'arrow_point', 'arrow_point'],
        [`${style} none`, stroke, 'none', 'none'],
      ]),
    );
  });

  it('names what it cannot show in comments', () => {
    const comments = renderFlowchartMermaid(everything)
      .split('\n')
      .filter((line) => line.startsWith('  %%'));
    expect(comments).toEqual([
      '  %% not shown: astray lies in process',
      '  %% not shown: lost lies in gone (unknown)',
      '  %% not shown: line own from outer to deep #34;step#34; with in, one of its ends lies in the other',
      '  %% not shown: line self from outer to outer, it leads from a group to itself',
      '  %% not shown: line unknown from circle to gone (unknown) with away, a node it names does not exist',
    ]);
  });

  it('writes an empty flowchart, top to bottom', async () => {
    const written = renderFlowchartMermaid(flowchartKind.create('A'));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty flowchart.\n');
    await read(written);
  });

  it('shows nodes of groups that lie in each other in a circle', async () => {
    const written = renderFlowchartMermaid({
      ...flowchartKind.create('A'),
      nodes: [
        { id: 'a', type: 'group', text: 'A', parent: 'b' },
        { id: 'b', type: 'group', text: 'B', parent: 'a' },
      ],
    });
    expect(written).toContain('%% not shown: A lies in B\n');
    expect([...(await read(written)).nodes.keys()].sort()).toEqual(['n0', 'n1']);
  });

  it.each([
    SPECIAL,
    'x"]\n  n9["y',
    '"`**md**`"',
    'end',
    'direction LR',
    'Direction tb',
    '- item',
    '1. item',
    ' ',
    '%%{init: {}}%%',
  ])('is not broken by the text %j', async (value) => {
    const { nodes, edges } = await read(
      renderFlowchartMermaid({
        ...flowchartKind.create(value),
        nodes: [
          { id: 'a', type: 'node', text: value },
          { id: 'g', type: 'group', text: value },
        ],
        lines: [{ id: value, from: 'a', to: 'g', text: value }],
      }),
    );
    const shown = value.replace(/\s+/g, ' ').trim() || ' ';
    expect([...nodes.values()].map((n) => n.label.replace(/\u00a0/g, ' '))).toEqual(
      expect.arrayContaining([shown]),
    );
    expect(nodes.size).toBe(2);
    expect(edges.map((e) => e.label)).toEqual([value.trim() ? shown : '']);
  });

  it('writes the direction of the flowchart', () => {
    const written = renderFlowchartMermaid({
      ...flowchartKind.create('A'),
      direction: 'bottom-top',
    });
    expect(written).toMatch(/^flowchart BT\n/);
  });

  it('is the content of the Mermaid exporter', async () => {
    const exporter = flowchartKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(order, { baseName: 'order' })).toEqual([
      { name: 'order.mmd', mediaType: 'text/vnd.mermaid', content: renderFlowchartMermaid(order) },
    ]);
  });
});
