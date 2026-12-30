// Steps with the arrows to and from notes and frames. f-flow goes from node to node and passes groups
// by, as their large boxes would win over everything in them; so a frame counts by its name alone.
import type { Rect } from '@gravionlabs/cartouche-format';
import type { CanvasAnnotations } from './canvas-annotations';
import type { CanvasConnection, CanvasNode, CanvasPoint } from './canvas-model';

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

export const isArrow = (key: string): key is ArrowKey =>
  key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight';

/** What is on the canvas to step to. */
export interface Steps {
  readonly nodes: readonly CanvasNode[];
  readonly connections: readonly CanvasConnection[];
  readonly annotations: CanvasAnnotations;
  /** By id, where the elements are drawn. */
  readonly places: ReadonlyMap<string, Rect>;
}

/**
 * Where an arrow goes from the element `from`, when notes or frames have a part in it: from one of
 * them to the nearest element, where it stays when nothing lies that way, or from anywhere to a frame
 * that is the nearest. `undefined` when they have none.
 */
export function annotationStep(from: string, key: ArrowKey, steps: Steps): string | undefined {
  const { frames, notes } = steps.annotations;
  const stops = stopsOf(steps);
  const origin = stops.get(from) ?? steps.places.get(from);
  if (!origin) return undefined;
  const next = nearest(origin, key, from, stops);
  const isFrame = (id: string | undefined) => frames.some((frame) => frame.id === id);
  if (isFrame(from) || notes.some(({ id }) => id === from)) return next ?? from;
  return isFrame(next) ? next : undefined;
}

/** The nearest note or frame that way, for a canvas that goes among its elements by itself. */
export function stepToAnnotation(from: string, key: ArrowKey, steps: Steps): string | undefined {
  const origin = steps.places.get(from);
  return origin && nearest(origin, key, from, annotationStops(steps.annotations));
}

function annotationStops({ frames, notes }: CanvasAnnotations): Map<string, Rect> {
  return new Map([
    ...notes.map(({ id, position, size }) => [id, { ...position, ...size }] as const),
    ...frames.map(({ id, position: { x, y }, size, name }) => {
      const at = name ? { y: y + name.y, height: name.height } : { y, height: 0 };
      return [id, { x, width: size.width, ...at }] as const;
    }),
  ]);
}

/** The nodes, the lines by the point between their ends, as f-flow takes them, and the annotations. */
function stopsOf({ nodes, connections, annotations, places }: Steps): Map<string, Rect> {
  const stops = new Map<string, Rect>();
  for (const { id } of nodes) {
    const place = places.get(id);
    if (place) stops.set(id, place);
  }
  for (const { id, sourceId, targetId, route, unselectable } of connections) {
    const [source, target] = [places.get(sourceId), places.get(targetId)];
    // Those with a route are not selected either.
    if (!source || !target || route || unselectable) continue;
    const [a, b] = [middleOf(source), middleOf(target)];
    stops.set(id, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: 0, height: 0 });
  }
  for (const [id, stop] of annotationStops(annotations)) stops.set(id, stop);
  return stops;
}

/** The nearest stop ahead by the measure of f-flow: what is off the way counts twice. */
function nearest(
  origin: Rect,
  key: ArrowKey,
  from: string,
  stops: ReadonlyMap<string, Rect>,
): string | undefined {
  const upright = key === 'ArrowUp' || key === 'ArrowDown';
  const back = key === 'ArrowUp' || key === 'ArrowLeft';
  const middle = middleOf(origin);
  let best: { id: string; score: number; away: number } | undefined;
  for (const [id, stop] of stops) {
    if (id === from) continue;
    const at = middleOf(stop);
    const ahead = (upright ? at.y - middle.y : at.x - middle.x) * (back ? -1 : 1);
    if (ahead <= 0) continue;
    const across = gap(origin.x, origin.width, stop.x, stop.width);
    const down = gap(origin.y, origin.height, stop.y, stop.height);
    const score = upright ? down + 2 * across : across + 2 * down;
    const away = Math.hypot(at.x - middle.x, at.y - middle.y);
    if (!best || score < best.score || (score === best.score && away < best.away)) {
      best = { id, score, away };
    }
  }
  return best?.id;
}

/** The room between two spans; none when they overlap. */
const gap = (a: number, aLength: number, b: number, bLength: number): number =>
  Math.max(0, b - (a + aLength), a - (b + bLength));

const middleOf = ({ x, y, width, height }: Rect): CanvasPoint => ({
  x: x + width / 2,
  y: y + height / 2,
});
