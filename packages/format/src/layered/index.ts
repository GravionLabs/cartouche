/*! @license
 * The layout in layers of dagre 3.1.5 (https://github.com/dagrejs/dagre, lib/), rewritten for the graphs of
 * `layoutGraph` to place the same, only faster. MIT License:
 *
 * Copyright (c) 2012-2014 Chris Pettitt
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without
 * limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so, subject to the following
 * conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions
 * of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
 * TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
 * THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

// What makes the graphs simpler than those dagre takes: no node holds another one, every edge has the weight
// 1, and every edge that joins two nodes passes at least one rank, where its label goes.

import type { Direction } from '../direction';
import type { Point, Size } from '../point';
import { LABEL, type Link, PASS, type Ranked, SELF, addNode, layerMatrix } from './graph';
import { orderNodes } from './order';
import { positionX, positionY } from './position';
import { type InputLink, acyclicLinks, assignRanks } from './rank';

export interface LayeredNode extends Size {
  readonly id: string;
}

export interface LayeredEdge {
  /** The index of a node. */
  readonly source: number;
  readonly target: number;
  readonly label?: Size;
}

export interface LayeredOptions {
  readonly direction: Direction;
  /** Between nodes of the same rank, and between ranks. */
  readonly nodeSep: number;
  readonly layerSep: number;
}

export interface LayeredResult {
  /** The center of each node. */
  readonly nodes: readonly Point[];
  /** The center of the label of each edge that has room for one; `NaN` where the layout finds no place. */
  readonly labels: readonly (Point | undefined)[];
}

/** Room between an edge and what is beside it, and between a line and a label beside it. */
const EDGE_SEP = 20;
const LABEL_OFFSET = 10;
/** Every edge passes a rank, so that there is room for its label. */
const MIN_LENGTH = 2;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Places the nodes; the same input gives the same result. */
export function layeredLayout(
  input: readonly LayeredNode[],
  edges: readonly LayeredEdge[],
  { direction, nodeSep, layerSep }: LayeredOptions,
): LayeredResult {
  const across = direction === 'left-right' || direction === 'right-left';
  const backwards = direction === 'bottom-top' || direction === 'right-left';
  if (input.length === 0) return { nodes: [], labels: [] };

  // dagre keeps its nodes in an object, which puts ids that are numbers first.
  const numberOf = (i: number): number => {
    const { id } = input[i];
    const value = Number(id);
    return String(value >>> 0) === id && value < 4294967295 ? value : Infinity;
  };
  const inputOf = input.map((_, i) => i);
  const numbered = inputOf.filter((i) => numberOf(i) !== Infinity).length;
  if (numbered) {
    inputOf.sort((a, b) => (numberOf(a) === numberOf(b) ? 0 : numberOf(a) - numberOf(b)));
  }
  const nodeOf: number[] = [];
  inputOf.forEach((i, v) => (nodeOf[i] = v));

  // The room of each edge: a label in the middle of the line, else a little beside it.
  const room = edges.map(({ label }): Size => {
    const { width, height } = label ?? { width: 0, height: 0 };
    if (label) return { width, height };
    return across
      ? { width, height: height + LABEL_OFFSET }
      : { width: width + LABEL_OFFSET, height };
  });
  const joining: InputLink[] = [];
  const own = input.map((): number[] => []);
  edges.forEach(({ source, target }, edge) => {
    if (source === target) own[nodeOf[source]].push(edge);
    else joining.push({ source: nodeOf[source], target: nodeOf[target], edge });
  });

  const links = acyclicLinks(input.length, joining);
  const rank = assignRanks(input.length, links, MIN_LENGTH, numbered);
  const lowest = rank.reduce((a, b) => Math.min(a, b));
  const graph: Ranked = {
    rank: [],
    width: [],
    height: [],
    kind: [],
    above: [],
    below: [],
    link: [],
  };
  /** Across the flow of a graph from left to right, widths are heights. */
  const node = (kind: number, r: number, { width, height }: Size, link?: Link): number =>
    addNode(graph, kind, r, across ? height : width, across ? width : height, link);
  inputOf.forEach((i, v) => node(0, rank[v] - lowest, input[i]));

  const labelNode: (number | undefined)[] = [];
  for (const link of links) {
    const from = graph.rank[link.from];
    const to = graph.rank[link.to];
    const size = room[link.edge];
    const middle = size.width && size.height ? (to - from) / 2 + from : undefined;
    let previous = link.from;
    for (let r = from + 1; r < to; r++) {
      const v =
        r === middle ? node(LABEL, r, size, link) : node(PASS, r, { width: 0, height: 0 }, link);
      if (r === middle) labelNode[link.edge] = v;
      graph.below[previous].push(v);
      graph.above[v].push(previous);
      previous = v;
    }
    graph.below[previous].push(link.to);
    graph.above[link.to].push(previous);
  }

  const order = orderNodes(graph);

  // Beside each node the room for its edges to itself.
  for (const layer of layerMatrix(graph, order)) {
    let shift = 0;
    layer.forEach((v, i) => {
      order[v] = i + shift;
      if (v >= input.length) return;
      for (const edge of own[v]) {
        labelNode[edge] = node(SELF, graph.rank[v], room[edge]);
        order[labelNode[edge]] = i + ++shift;
      }
    });
  }

  const layers = layerMatrix(graph, order);
  const y = positionY(graph, layers, layerSep / 2);
  const x = positionX(graph, layers, { node: nodeSep, edge: EDGE_SEP, rank: layerSep / 2 });

  /** From the flow from top to bottom into the direction asked for. */
  const turn = ({ x, y, width, height }: Box): Box => {
    const down = backwards ? -y : y;
    return across ? { x: down, y: x, width: height, height: width } : { x, y: down, width, height };
  };
  const boxes = inputOf.map((i, v) => {
    const { width, height } = input[i];
    return turn({
      x: x[v]!,
      y: y[v],
      width: across ? height : width,
      height: across ? width : height,
    });
  });
  const labels = edges.map(({ label, source, target }, edge): Box | undefined => {
    const v = labelNode[edge];
    if (v === undefined) return undefined;
    const size = room[edge];
    const box = { x: x[v]!, y: y[v], width: size.width, height: size.height };
    // The room beside the line is not part of the label.
    if (!label) {
      box.width -= LABEL_OFFSET;
      box.x += box.width / 2 + LABEL_OFFSET;
    }
    // What dagre makes of the size depends on whether the edge was taken out as one to itself.
    if (source !== target && across) [box.width, box.height] = [box.height, box.width];
    return turn(box);
  });

  // Everything is moved to start at the origin.
  let left = Infinity;
  let top = Infinity;
  for (const box of [...boxes, ...labels]) {
    if (!box) continue;
    left = Math.min(left, box.x - box.width / 2);
    top = Math.min(top, box.y - box.height / 2);
  }
  const centers = Array.from({ length: input.length }, (_, i): Point => {
    const box = boxes[nodeOf[i]];
    return { x: box.x - left, y: box.y - top };
  });
  return {
    nodes: centers,
    labels: edges.map(({ label }, edge) => {
      if (!label) return undefined;
      const box = labels[edge];
      return box ? { x: box.x - left, y: box.y - top } : { x: NaN, y: NaN };
    }),
  };
}
