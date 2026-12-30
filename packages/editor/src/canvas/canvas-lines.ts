// What the template of the canvas needs of its connections.
import { EFConnectionBehavior, EFConnectionConnectableSide, EFConnectionType } from '@foblex/flow';
import type {
  CanvasConnection,
  CanvasLineText,
  CanvasMarker,
  CanvasPoint,
  CanvasText,
} from './canvas-model';
import { alongRoute, ROUTED, sideOf } from './connection-lines';

/** The radius of the corners of a line with a path. */
export const CORNER = 8;

/** With the node, as the anchor at a new node is made before that at the old one is gone. */
export const anchorId = (connectionId: string, type: 'source' | 'target', nodeId: string): string =>
  `${connectionId}~${type}~${nodeId}`;

/** The dot of a node to draw a line from. */
export const dotId = (nodeId: string): string => `${nodeId}~dot`;

/** A point of a node where a line ends: a connector of its own, so that lines do not share one. */
interface Anchor extends CanvasPoint {
  readonly id: string;
  readonly type: 'source' | 'target';
}

/** The ends of the lines at each of these nodes and groups, from its top left corner. */
export function lineAnchors(
  ends: readonly { readonly id: string; readonly position: CanvasPoint }[],
  connections: readonly CanvasConnection[],
): ReadonlyMap<string, readonly Anchor[]> {
  const nodes = new Map(ends.map((node) => [node.id, node]));
  const anchors = new Map<string, Anchor[]>();
  for (const { id, sourceId, targetId, path } of connections) {
    if (!path) continue;
    for (const [nodeId, type, at] of [
      [sourceId, 'source', path[0]!],
      [targetId, 'target', path[path.length - 1]!],
    ] as const) {
      const node = nodes.get(nodeId);
      if (!node) continue;
      const anchor: Anchor = {
        id: anchorId(id, type, nodeId),
        type,
        x: at.x - node.position.x,
        y: at.y - node.position.y,
      };
      anchors.set(nodeId, [...(anchors.get(nodeId) ?? []), anchor]);
    }
  }
  return anchors;
}

/** The side of the square the "+" of a line takes (WCAG 2.5.8). */
export const INSERT_SIZE = 24;

/** The shares of the length where the "+" is tried, the middle first. */
const INSERT_SHARES = [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85];

/** Where a text of a line is drawn, with its padding and border, a little more rather than less. */
function textBox({ position, size }: CanvasText) {
  const [width, height] = [(size?.width ?? 0) + 12, (size?.height ?? 0) + 2];
  return { x: position.x - width / 2, y: position.y - height / 2, width, height };
}

/** The point at this share of the length of a line. */
export function pointAlong(path: readonly CanvasPoint[], share: number): CanvasPoint {
  const lengths = path.slice(1).map((to, i) => Math.hypot(to.x - path[i]!.x, to.y - path[i]!.y));
  let left = lengths.reduce((sum, length) => sum + length, 0) * share;
  for (const [i, length] of lengths.entries()) {
    if (length > 0 && left <= length) {
      const [from, to, at] = [path[i]!, path[i + 1]!, left / length];
      return { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
    }
    left -= length;
  }
  return path[0] ?? { x: 0, y: 0 };
}

/**
 * Where the "+" of a line stands, or another square of this size: on it, as near its middle as no
 * text of it is covered; where its texts leave no such place, right of them.
 */
export function insertPoint(
  path: readonly CanvasPoint[],
  texts: readonly CanvasText[] = [],
  size = INSERT_SIZE,
): CanvasPoint {
  const boxes = texts.map(textBox);
  const half = size / 2;
  const covered = ({ x, y }: CanvasPoint) =>
    boxes.filter(
      (box) =>
        x + half > box.x &&
        x - half < box.x + box.width &&
        y + half > box.y &&
        y - half < box.y + box.height,
    );
  const onLine = INSERT_SHARES.map((share) => pointAlong(path, share));
  const free = onLine.find((point) => covered(point).length === 0);
  if (free) return free;
  let point = onLine[0]!;
  // Every step passes at least one more text.
  for (let hit = covered(point); hit.length > 0; hit = covered(point)) {
    point = { x: Math.max(...hit.map((box) => box.x + box.width)) + half, y: point.y };
  }
  return point;
}

/** A point f-flow places at a share of the length, and how far from there the content goes. */
const place = (position: number, dx: number, dy: number) => ({
  position,
  transform: `translate(${dx}px, ${dy}px) translate(-50%, -50%)`,
});

/** The connections as the template draws them. */
export function drawnLines(
  connections: readonly CanvasConnection[],
  markers: Readonly<Record<string, CanvasMarker>>,
  edited: CanvasLineText | undefined,
  insertable: string | undefined,
) {
  return connections.map((connection) => {
    const { id, sourceId, targetId, path, route, sides } = connection;
    const end = (name: string | undefined) =>
      name !== undefined && markers[name] ? { name, ...markers[name] } : undefined;
    const along = (point: CanvasPoint) => {
      const { position, dx, dy } = alongRoute(path!, point);
      return place(position, dx, dy);
    };
    // Without a path there is nothing to measure along: the texts sit in the middle.
    const editedKey = edited?.lineId === id ? edited.key : undefined;
    const texts = (connection.texts ?? []).map((text) => ({
      ...text,
      ...(path ? along(text.position) : place(0.5, 0, 0)),
      edited: text.key === editedKey,
    }));
    // A line without that text gets the field in its middle.
    if (editedKey !== undefined && !texts.some((text) => text.edited)) {
      texts.push({ key: editedKey, text: '', ...place(0.5, 0, 0), edited: true });
    }
    // Not while a text of the line is typed: the field is wider than the text.
    const insert =
      insertable !== id || editedKey !== undefined
        ? undefined
        : path
          ? along(insertPoint(path, connection.texts))
          : place(0.5, 0, 0);
    const common = {
      ...connection,
      texts,
      insert,
      start: end(connection.startMarker),
      finish: end(connection.endMarker),
    };
    if (!path) {
      return {
        ...common,
        source: sourceId,
        target: targetId,
        type: route === 'segment' ? EFConnectionType.SEGMENT : EFConnectionType.STRAIGHT,
        behavior: route ? EFConnectionBehavior.FIXED_CENTER : EFConnectionBehavior.FLOATING,
        sourceSide: sides?.source ?? EFConnectionConnectableSide.DEFAULT,
        targetSide: sides?.target ?? EFConnectionConnectableSide.DEFAULT,
        radius: 6,
        unselectable: !!route || !!connection.unselectable,
        waypoints: undefined,
      };
    }
    return {
      ...common,
      source: anchorId(id, 'source', sourceId),
      target: anchorId(id, 'target', targetId),
      type: ROUTED,
      behavior: EFConnectionBehavior.FIXED_CENTER,
      sourceSide: sideOf(path[0]!, path[1]!),
      targetSide: sideOf(path[path.length - 1]!, path[path.length - 2]!),
      radius: CORNER,
      unselectable: !!connection.unselectable,
      waypoints: path.map(({ x, y }) => ({ x, y })),
    };
  });
}
