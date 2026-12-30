// @vitest-environment jsdom
import { dataFlowDiagramKind, renderDataFlowDiagramMermaid } from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';
import { AWKWARD, diagram, filledWith, nested } from './testing-diagrams-export';
import { read } from './testing-mermaid';

describe('renderDataFlowDiagramMermaid', () => {
  it('writes shapes, nested subgraphs and thick lines for crossing flows', async () => {
    const written = renderDataFlowDiagramMermaid(nested);
    expect(written.replace(/^ {2}accDescr: .*\n/m, '')).toBe(`flowchart LR
  accTitle: Shop
  n0["Customer"]
  subgraph n1["Cloud"]
    n2("Web")
    subgraph n3["Data zone"]
      n4[("Orders")]
      n5("Report")
    end
  end
  n0 ==>|"cart<br/>[HTTPS]"| n2
  n2 ==>|"order"| n4
  n4 --> n5
  n5 ==>|"[SMTP]"| n0
  %% description of Web: Serves pages.
`);
    const { nodes, edges } = await read(written);
    expect(nodes.get('n3')).toMatchObject({ group: true, parent: 'n1' });
    expect(nodes.get('n4')).toMatchObject({ shape: 'cylinder', parent: 'n3' });
    expect(edges.map((e) => e.thickness)).toEqual(['thick', 'thick', 'normal', 'thick']);
  });

  it('writes an empty diagram', async () => {
    const written = renderDataFlowDiagramMermaid(diagram([]));
    expect(written).toBe('flowchart TB\n  accTitle: A\n  accDescr: An empty data flow diagram.\n');
    await read(written);
  });

  it('keeps what it cannot show in comments', async () => {
    const written = renderDataFlowDiagramMermaid(
      diagram(
        [
          { id: 'b', type: 'boundary', name: 'B' },
          { id: 'p', type: 'process', name: 'P', parent: 'b' },
          { id: 'q', type: 'process', name: 'Q', parent: 'p' },
          { id: 'c', type: 'boundary', name: 'C', parent: 'c' },
          { id: 'e', type: 'boundary', name: 'E' },
        ],
        [
          { id: 'up', from: 'p', to: 'b', text: 't', protocol: 'x' },
          { id: 'self', from: 'b', to: 'b' },
          { id: 'lost', from: 'p', to: 'gone' },
          { id: 'empty', from: 'e', to: 'e' },
          { id: 'out', from: 'p', to: 'e' },
        ],
      ),
    );
    expect(written).toContain('%% parent of Q not shown: P\n');
    expect(written).toContain('%% parent of C not shown: C\n');
    expect(written).toContain(
      '%% not shown: flow up from P to B with t<br/>[x], one of its ends lies in the other\n',
    );
    expect(written).toContain(
      '%% not shown: flow self from B to B, it leads from a boundary to itself\n',
    );
    expect(written).toContain(
      '%% not shown: flow lost from P to gone (unknown), an element it names does not exist\n',
    );
    const { edges } = await read(written);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([
      ['n4', 'n4'],
      ['n1', 'n4'],
    ]);
  });

  it('escapes special characters, and Mermaid shows them', async () => {
    const value = AWKWARD[0]!;
    const { title, nodes, edges } = await read(renderDataFlowDiagramMermaid(filledWith(value)));
    expect(title).toBe(value);
    expect(nodes.get('n1')?.label).toBe(value);
    expect(edges[0]?.label).toBe(`${value}<br/>[${value}]`);
  });

  it.each(AWKWARD)('is not broken by the text %j', async (value) => {
    const { nodes, edges } = await read(renderDataFlowDiagramMermaid(filledWith(value)));
    expect([...nodes.keys()].sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
    expect(edges.map(({ from, to }) => [from, to])).toEqual([
      ['n3', 'n1'],
      ['n1', 'n2'],
    ]);
  });

  it('is the content of the Mermaid exporter', async () => {
    const exporter = dataFlowDiagramKind.exporters.find((e) => e.id === 'mermaid');
    expect(await exporter?.export(nested, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.mmd',
        mediaType: 'text/vnd.mermaid',
        content: renderDataFlowDiagramMermaid(nested),
      },
    ]);
  });
});
