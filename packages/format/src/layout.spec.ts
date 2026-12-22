import { describe, expect, it } from 'vitest';
import { DIRECTIONS, type Graph, type Rect, layoutGraph } from '@gravionlabs/cartouche-format';

const size = { width: 100, height: 40 };
const graph: Graph = {
  nodes: [
    { id: 'a', ...size },
    { id: 'b', ...size },
  ],
  edges: [{ id: 'e', source: 'a', target: 'b' }],
};

const at = (rects: ReadonlyMap<string, Rect>, id: string) => rects.get(id)!;

describe('layoutGraph', () => {
  it.each(DIRECTIONS)('lets the edges run %s', (direction) => {
    const { nodes } = layoutGraph(graph, { direction });
    const [a, b] = [at(nodes, 'a'), at(nodes, 'b')];
    const ahead = {
      'top-bottom': b.y - a.y,
      'bottom-top': a.y - b.y,
      'left-right': b.x - a.x,
      'right-left': a.x - b.x,
    }[direction];
    expect(ahead).toBeGreaterThan(0);
  });

  it('gives top-left corners, the sizes and the bounds', () => {
    const { nodes, bounds } = layoutGraph(graph);
    expect(at(nodes, 'a')).toEqual({ x: 0, y: 0, ...size });
    expect(at(nodes, 'b')).toEqual({ x: 0, y: 100, ...size });
    expect(bounds).toEqual({ x: 0, y: 0, width: 100, height: 140 });
  });

  it('leaves more room when spacious', () => {
    const gap = (spacing: 'compact' | 'spacious') =>
      at(layoutGraph(graph, { spacing }).nodes, 'b').y;
    expect(gap('spacious')).toBeGreaterThan(gap('compact'));
  });

  it('keeps room for labels of parallel edges and of loops', () => {
    const label = { width: 80, height: 20 };
    const { labels } = layoutGraph({
      nodes: graph.nodes,
      edges: [
        { id: 'one', source: 'a', target: 'b', label },
        { id: 'two', source: 'a', target: 'b', label },
        { id: 'loop', source: 'a', target: 'a' },
      ],
    });
    expect([...labels.keys()]).toEqual(['one', 'two']);
    expect(at(labels, 'one')).not.toEqual(at(labels, 'two'));
  });

  it('is deterministic', () => {
    expect(layoutGraph(graph)).toEqual(layoutGraph(graph));
  });

  it('gives empty bounds for an empty graph', () => {
    expect(layoutGraph({ nodes: [], edges: [] }).bounds).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it('refuses an edge to a node that is not there', () => {
    expect(() =>
      layoutGraph({ nodes: graph.nodes, edges: [{ id: 'e', source: 'a', target: 'z' }] }),
    ).toThrow('The edge "e"');
  });
});
