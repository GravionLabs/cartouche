// The lanes of an activity diagram: the nodes of a lane are moved across the flow into its band
// (ADR 0021, rule 8). The order along the flow is that of the layout without lanes.

import { textSize } from '@gravionlabs/cartouche-drawing';
import { type Direction, isHorizontal, type Rect, type Size } from '@gravionlabs/cartouche-format';
import type { ActivityLane, ActivityNode } from './model';

/** Room between the border of a lane and the nodes in it, and around its name. */
export const LANE_PADDING = 16;
/** Room above and below the name of a lane, and beside it in a row. */
const NAME_PADDING = 8;
/** How narrow a column and how low a row may be. */
const MIN_COLUMN = 80;
const MIN_ROW = 48;

/** The band of a lane: a column, or a row for a flow to the left or right. */
export interface ActivityLaneBand extends Rect {
  readonly id: string;
  readonly name: string;
  /** The part of the band that has its name, at the start of the flow. */
  readonly heading: Rect;
}

export interface ActivityLanes {
  /** In the order of the diagram. */
  readonly lanes: readonly ActivityLaneBand[];
  /** The strip after the last lane with the nodes outside all lanes; unset without any. */
  readonly outside?: Rect;
}

/** From where to where a band reaches across the flow. */
interface Span {
  readonly start: number;
  readonly end: number;
}

export interface LaneSpans {
  /** One per lane. */
  readonly lanes: readonly Span[];
  readonly outside?: Span;
}

/**
 * Moves the nodes of each lane across the flow, all by the same distance, until the lanes follow each
 * other in the order of the list with the nodes outside all lanes after them; a lane that is there
 * already stays. `rects` is changed, in whole pixels. `rooms` has the nodes that want more room than
 * their shape takes.
 */
export function moveIntoLanes(
  lanes: readonly ActivityLane[],
  nodes: readonly ActivityNode[],
  direction: Direction,
  rects: Map<string, Rect>,
  rooms: ReadonlyMap<string, Size>,
): LaneSpans {
  const rows = isHorizontal(direction);
  const at = rows ? 'y' : 'x';
  const size = rows ? 'height' : 'width';
  const known = new Set(lanes.map(({ id }) => id));
  const members = new Map<string | undefined, string[]>();
  for (const { id, lane } of nodes) {
    const key = lane !== undefined && known.has(lane) ? lane : undefined;
    const group = members.get(key);
    if (group) group.push(id);
    else members.set(key, [id]);
  }

  /** What the nodes of one group take across the flow. */
  const extentOf = (ids: readonly string[] = []): Span | undefined => {
    let [start, end] = [Infinity, -Infinity];
    for (const id of ids) {
      const rect = rects.get(id)!;
      const extra = Math.ceil(Math.max(0, (rooms.get(id)?.[size] ?? 0) - rect[size]) / 2);
      start = Math.min(start, rect[at] - extra);
      end = Math.max(end, rect[at] + rect[size] + extra);
    }
    return ids.length > 0 ? { start, end } : undefined;
  };
  /** How wide a column or how high a row has to be for the name. */
  const least = ({ name }: ActivityLane): number => {
    const text = textSize(name);
    return rows
      ? Math.max(MIN_ROW, Math.ceil(text.height) + 2 * NAME_PADDING)
      : Math.max(MIN_COLUMN, Math.ceil(text.width) + 2 * NAME_PADDING);
  };

  const groups = lanes.map((lane) => ({ ids: members.get(lane.id), width: least(lane) }));
  const outside = members.get(undefined);
  if (outside) groups.push({ ids: outside, width: 0 });
  const extents = groups.map(({ ids }) => extentOf(ids));
  /** The room before the nodes of a lane that starts at them: more for a name wider than them. */
  const lead = (width: number, { start, end }: Span) =>
    Math.max(LANE_PADDING, Math.ceil((width - (end - start)) / 2));

  // The first lane with nodes stays where it is, with the empty lanes before it.
  const first = extents.findIndex((extent) => extent !== undefined);
  let border = 0;
  if (first >= 0) {
    border = extents[first]!.start - lead(groups[first]!.width, extents[first]!);
    for (const { width } of groups.slice(0, first)) border -= width;
  }

  const borders = [border];
  /** Where the nodes of the lane before end; unset when it has none. */
  let used: number | undefined;
  groups.forEach(({ ids, width }, index) => {
    let extent = extents[index];
    if (index > 0) {
      const previous = borders[index - 1]!;
      const narrowest = previous + groups[index - 1]!.width;
      const lowest = Math.max(narrowest, used ?? narrowest);
      if (!extent) border = lowest;
      else if (extent.start >= lowest) {
        const between =
          used === undefined
            ? extent.start - LANE_PADDING
            : // `+ 0` turns `-0` into `0`.
              Math.round((used + extent.start) / 2) + 0;
        border = Math.min(extent.start, Math.max(lowest, between));
      } else {
        border = Math.max(narrowest, used === undefined ? narrowest : used + LANE_PADDING);
        const by = border + lead(width, extent) - extent.start;
        for (const id of ids!) {
          const rect = rects.get(id)!;
          rects.set(id, { ...rect, [at]: rect[at] + by });
        }
        extent = { start: extent.start + by, end: extent.end + by };
      }
      borders[index] = border;
    }
    used = extent?.end;
  });
  const last = groups.at(-1)!;
  borders.push(
    Math.max(borders.at(-1)! + last.width, used === undefined ? -Infinity : used + LANE_PADDING),
  );

  const spans = groups.map((_, i) => ({ start: borders[i]!, end: borders[i + 1]! }));
  return {
    lanes: spans.slice(0, lanes.length),
    ...(outside ? { outside: spans[lanes.length]! } : {}),
  };
}

/**
 * The bands of the lanes, all equally long along the flow: around `drawn`, which is everything of the
 * diagram, with the names before it, so that no line or text crosses them.
 */
export function laneBands(
  lanes: readonly ActivityLane[],
  spans: LaneSpans,
  direction: Direction,
  drawn: readonly Rect[],
): ActivityLanes {
  const rows = isHorizontal(direction);
  const reversed = direction === 'bottom-top' || direction === 'right-left';
  const names = lanes.map(({ name }) => textSize(name));
  const heading = Math.ceil(
    Math.max(...names.map((text) => (rows ? text.width : text.height))) + 2 * NAME_PADDING,
  );

  let [low, high] = [Infinity, -Infinity];
  for (const rect of drawn) {
    const [from, length] = rows ? [rect.x, rect.width] : [rect.y, rect.height];
    low = Math.min(low, from);
    high = Math.max(high, from + length);
  }
  if (drawn.length === 0) [low, high] = [0, MIN_ROW];
  low = Math.floor(low) - LANE_PADDING - (reversed ? 0 : heading);
  high = Math.ceil(high) + LANE_PADDING + (reversed ? heading : 0);

  const band = ({ start, end }: Span, from: number, length: number): Rect =>
    rows
      ? { x: from, y: start, width: length, height: end - start }
      : { x: start, y: from, width: end - start, height: length };
  return {
    lanes: lanes.map(({ id, name }, i) => ({
      id,
      name,
      ...band(spans.lanes[i]!, low, high - low),
      heading: band(spans.lanes[i]!, reversed ? high - heading : low, heading),
    })),
    ...(spans.outside ? { outside: band(spans.outside, low, high - low) } : {}),
  };
}
