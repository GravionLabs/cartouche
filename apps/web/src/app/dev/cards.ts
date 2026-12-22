import { CanvasConnection, CanvasNode } from '@gravionlabs/cartouche-editor/canvas';

export interface Card extends CanvasNode {
  readonly name: string;
  readonly attributes: readonly string[];
  readonly operations: readonly string[];
}

export const DEFAULT_COUNT = 100;
export const MAX_COUNT = 5000;

const COLUMN_WIDTH = 260;
const ROW_HEIGHT = 200;

/** The number of cards a query parameter asks for: a whole number from 0 to `MAX_COUNT`. */
export function cardCount(value: string | undefined): number {
  const count = value === undefined || value.trim() === '' ? NaN : Number(value);
  if (!Number.isInteger(count) || count < 0) return DEFAULT_COUNT;
  return Math.min(count, MAX_COUNT);
}

/** `count` cards in a square grid, connected as a binary tree. The same count gives the same cards. */
export function createCards(count: number): {
  nodes: readonly Card[];
  connections: readonly CanvasConnection[];
} {
  const columns = Math.ceil(Math.sqrt(count));
  const nodes = Array.from({ length: count }, (_, i): Card => {
    return {
      id: `card-${i}`,
      position: { x: (i % columns) * COLUMN_WIDTH, y: Math.floor(i / columns) * ROW_HEIGHT },
      name: `Class${i + 1}`,
      attributes: ['- id: string', '- createdAt: Date'],
      operations: ['+ save(): void'],
    };
  });
  const connections = nodes.slice(1).map((node, i): CanvasConnection => {
    const parent = Math.floor(i / 2);
    return { id: `link-${i + 1}`, sourceId: `card-${parent}`, targetId: node.id };
  });
  return { nodes, connections };
}
