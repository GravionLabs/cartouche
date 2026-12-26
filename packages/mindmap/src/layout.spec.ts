import {
  branchColors,
  layoutMindMap,
  mindMapKind,
  type MindMap,
  type MindMapNode,
  nodeLines,
  nodeSize,
} from '@gravionlabs/cartouche-mindmap';
import { NODE_COLORS, type Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';

const node = (id: string, ...children: MindMapNode[]): MindMapNode => ({
  id,
  text: id,
  children,
});

const map = (...children: MindMapNode[]): MindMap => ({
  ...mindMapKind.create('A'),
  root: node('root', ...children),
});

/** The ids of the children of the root on one side, from top to bottom. */
function side(model: MindMap, direction: 'left' | 'right', folded?: ReadonlySet<string>): string[] {
  const { elements } = layoutMindMap(model, folded);
  return model.root.children
    .map(({ id }) => [id, elements.get(id)!] as const)
    .filter(([, box]) => (direction === 'right' ? box.x > 0 : box.x < 0))
    .sort(([, a], [, b]) => a.y - b.y)
    .map(([id]) => id);
}

const middle = ({ y, height }: Rect) => y + height / 2;

describe('layoutMindMap', () => {
  it('splits branches of one height in the middle, the first ones on the right, in order', () => {
    const model = map(node('a'), node('b'), node('c'), node('d'));
    expect(side(model, 'right')).toEqual(['a', 'b']);
    expect(side(model, 'left')).toEqual(['c', 'd']);
  });

  it('puts the odd one and a single branch on the right', () => {
    expect(side(map(node('a'), node('b'), node('c')), 'right')).toEqual(['a', 'b']);
    expect(side(map(node('a')), 'right')).toEqual(['a']);
    expect(side(map(node('a')), 'left')).toEqual([]);
  });

  it('balances by the heights of the branches, not by their number', () => {
    const high = node('a', node('a1'), node('a2'), node('a3'));
    const model = map(high, node('b'), node('c'), node('d'));
    expect(side(model, 'right')).toEqual(['a']);
    expect(side(model, 'left')).toEqual(['b', 'c', 'd']);
  });

  it('puts the root around the origin and each level further out on its side', () => {
    const model = map(node('a', node('a1')), node('b', node('b1')));
    const { elements, routes } = layoutMindMap(model);
    const box = (id: string) => elements.get(id)!;
    expect(box('root').x).toBe(-box('root').width / 2);
    expect(middle(box('root'))).toBe(0);
    expect(box('a1').x).toBeGreaterThan(box('a').x + box('a').width);
    expect(box('b1').x + box('b1').width).toBeLessThan(box('b').x);
    expect(routes.get('a')).toEqual([
      { x: box('root').x + box('root').width, y: 0 },
      expect.anything(),
      expect.anything(),
      { x: box('a').x, y: middle(box('a')) },
    ]);
    expect(routes.get('b')![0]).toEqual({ x: box('root').x, y: 0 });
    expect(routes.get('b')![3]).toEqual({ x: box('b').x + box('b').width, y: middle(box('b')) });
    expect(routes.has('root')).toBe(false);
  });

  it('has bounds around every node', () => {
    const model = map(node('a', node('a1')), node('b'));
    const { bounds, elements } = layoutMindMap(model);
    const boxes = [...elements.values()];
    expect(bounds.x).toBe(Math.min(...boxes.map(({ x }) => x)));
    expect(bounds.y).toBe(Math.min(...boxes.map(({ y }) => y)));
    expect(bounds.x + bounds.width).toBe(Math.max(...boxes.map((b) => b.x + b.width)));
    expect(bounds.y + bounds.height).toBe(Math.max(...boxes.map((b) => b.y + b.height)));
  });

  it('leaves out the branches of folded nodes and marks them', () => {
    const model = map(node('a', node('a1', node('a2'))), node('b', node('b1')));
    const { elements, routes, marks, bounds } = layoutMindMap(model, new Set(['a', 'b']));
    expect([...elements.keys()]).toEqual(['root', 'a', 'b']);
    expect([...routes.keys()]).toEqual(['a', 'b']);
    expect([...marks.keys()]).toEqual(['a', 'b']);
    const [right] = marks.get('a')!;
    const [left] = marks.get('b')!;
    expect(right!.x).toBeGreaterThan(elements.get('a')!.x + elements.get('a')!.width);
    expect(left!.x + left!.width).toBeLessThan(elements.get('b')!.x);
    expect(bounds.x).toBe(left!.x);
    expect(bounds.x + bounds.width).toBe(right!.x + right!.width);
  });

  it('marks a folded root on each side that has branches', () => {
    const both = layoutMindMap(map(node('a'), node('b')), new Set(['root']));
    expect([...both.elements.keys()]).toEqual(['root']);
    expect(both.marks.get('root')).toHaveLength(2);
    expect(layoutMindMap(map(node('a')), new Set(['root'])).marks.get('root')).toHaveLength(1);
  });

  it('marks neither a folded leaf nor an id that no node has', () => {
    const model = map(node('a'));
    const layout = layoutMindMap(model, new Set(['a', 'nothing']));
    expect(layout.marks.size).toBe(0);
    expect(layout).toEqual(layoutMindMap(model));
  });

  it('keeps every branch on its side when one is folded', () => {
    const model = map(node('a', node('a1'), node('a2'), node('a3')), node('b'), node('c'));
    expect(side(model, 'right', new Set(['a']))).toEqual(['a']);
    expect(side(model, 'left', new Set(['a']))).toEqual(['b', 'c']);
  });
});

describe('nodeLines and nodeSize', () => {
  it('breaks a long line at spaces and a long word within', () => {
    expect(nodeLines(`${'a'.repeat(20)} ${'b'.repeat(20)}`)).toEqual([
      'a'.repeat(20),
      'b'.repeat(20),
    ]);
    expect(nodeLines('c'.repeat(70))).toEqual(['c'.repeat(32), 'c'.repeat(32), 'c'.repeat(6)]);
    expect(nodeLines(`  ${'d'.repeat(40)}`)).toEqual([`  ${'d'.repeat(30)}`, 'd'.repeat(10)]);
  });

  it('counts code points', () => {
    expect(nodeLines('🚀'.repeat(33))).toEqual(['🚀'.repeat(32), '🚀']);
  });

  it('keeps the lines of the text, without blank ones around it', () => {
    expect(nodeLines('\n one\r\n\ttwo\rthree \n\nfour\n\n')).toEqual([
      ' one',
      ' two',
      'three',
      '',
      'four',
    ]);
    expect(nodeLines(' \n ')).toEqual(['']);
  });

  it('grows with the lines and the longest of them', () => {
    const one = nodeSize(node('abcdefgh'));
    const two = nodeSize(node('abcdefgh\nabcdefghij'));
    expect(two.width).toBe(one.width + 16);
    expect(two.height).toBe(one.height + 18);
    expect(nodeSize(node('a')).width).toBe(48);
  });
});

describe('branchColors', () => {
  const colored: MindMapNode = {
    ...node('b', node('b1', { ...node('b2', node('b3')), color: '#010203' })),
    color: 'teal',
  };

  it('takes the own color, else that of the nearest ancestor, else one by the place', () => {
    const colors = branchColors(map(node('a', node('a1')), colored, node('c')));
    expect(Object.fromEntries(colors)).toEqual({
      a: NODE_COLORS[0],
      a1: NODE_COLORS[0],
      b: 'teal',
      b1: 'teal',
      b2: '#010203',
      b3: '#010203',
      c: NODE_COLORS[2],
    });
  });

  it('starts the palette anew behind its end', () => {
    const many = Array.from({ length: NODE_COLORS.length + 1 }, (_, i) => node(`n${i}`));
    expect(branchColors(map(...many)).get(`n${NODE_COLORS.length}`)).toBe(NODE_COLORS[0]);
  });

  it('takes the color of the root before the palette', () => {
    const model = map(node('a'), colored);
    const colors = branchColors({ ...model, root: { ...model.root, color: 'red' } });
    expect(colors.get('a')).toBe('red');
    expect(colors.get('b1')).toBe('teal');
  });
});
