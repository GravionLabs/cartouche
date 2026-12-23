// Where the actors without a position go: beside the use cases they take part in, outside of all.

import { overlaps, textSize } from '@gravionlabs/cartouche-drawing';
import {
  type Direction,
  type Point,
  type Rect,
  type Spacing,
  SPACING_GAPS,
} from '@gravionlabs/cartouche-format';
import type { UseCaseElement, UseCaseRelation } from './model';
import { useCaseSize } from './size';
import { relationText } from './text';

/** The side of the diagram an actor is on: where the direction comes from, or where it goes to. */
type Side = 'start' | 'end';

interface Actor {
  readonly element: UseCaseElement;
  /** What it has relations with that is no actor. */
  readonly takesPart: Rect[];
  /** The actors it is a special one of, and those that are special ones of it. */
  readonly generals: Actor[];
  readonly specials: Actor[];
  /** How often an association leads to it, less how often one leads from it. */
  to: number;
  /** The room the texts of its lines need. */
  text: { width: number; height: number };
}

interface Placing {
  readonly actor: Actor;
  readonly side: Side;
  /** How many columns lie between it and the use cases. */
  readonly column: number;
  /** Where its middle should be, across the direction. */
  readonly wanted: number;
}

export interface Surroundings {
  /** All actors without a position. */
  readonly actors: readonly UseCaseElement[];
  readonly relations: readonly UseCaseRelation[];
  /** Where everything is that is placed already; at least one of them is no actor. */
  readonly placed: ReadonlyMap<string, Rect>;
  /** Which of those are actors, placed by their positions. */
  readonly fixed: ReadonlySet<string>;
  /** Which of those are use cases. */
  readonly useCases: ReadonlySet<string>;
  readonly direction: Direction;
  readonly spacing?: Spacing;
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The rectangle of each actor. They stand in a column before or behind everything else, seen along the
 * direction, on the side nearer to what they take part in, and level with it. A special actor stands
 * outside of the general one, where the direction is level, and else beside it.
 */
export function placeActors(around: Surroundings): Map<string, Rect> {
  const { placed, fixed, direction } = around;
  const level = direction === 'left-right' || direction === 'right-left';
  const reversed = direction === 'right-left' || direction === 'bottom-top';
  const gaps = SPACING_GAPS[around.spacing ?? 'normal'];
  // Along the direction and across it.
  const along = (r: Rect) => (level ? r.x + r.width / 2 : r.y + r.height / 2);
  const across = (r: Rect) => (level ? r.y + r.height / 2 : r.x + r.width / 2);

  const content = union([...placed].flatMap(([id, rect]) => (fixed.has(id) ? [] : [rect])));
  const cases = [...placed].flatMap(([id, rect]) => (around.useCases.has(id) ? [along(rect)] : []));
  const first = cases.length > 0 ? Math.min(...cases) : along(content);
  const last = cases.length > 0 ? Math.max(...cases) : along(content);

  const actors = actorsOf(around);
  const obstacleCases = [...around.useCases].map((id) => placed.get(id)!);
  /** How many use cases the lines of an actor on a side would run through, about. */
  const crossed = (parts: readonly Rect[], side: Side): number => {
    const before = (side === 'start') !== reversed;
    const main = level
      ? before
        ? content.x - gaps.layer
        : content.x + content.width + gaps.layer
      : before
        ? content.y - gaps.layer
        : content.y + content.height + gaps.layer;
    const cross = mean(parts.map(across));
    const from = level ? { x: main, y: cross } : { x: cross, y: main };
    return parts.reduce((sum, part) => {
      const to = { x: part.x + part.width / 2, y: part.y + part.height / 2 };
      return sum + obstacleCases.filter((r) => r !== part && runsThrough(from, to, r)).length;
    }, 0);
  };
  const sideOf = (actor: Actor): Side => {
    const parts = takesPart(actor);
    if (parts.length > 0) {
      const difference = crossed(parts, 'start') - crossed(parts, 'end');
      if (difference !== 0) return difference < 0 ? 'start' : 'end';
    }
    const middle = parts.length > 0 ? mean(parts.map(along)) : (first + last) / 2;
    const fromStart = reversed ? last - middle : middle - first;
    const fromEnd = reversed ? middle - first : last - middle;
    if (Math.abs(fromStart - fromEnd) > 1) return fromStart < fromEnd ? 'start' : 'end';
    return actor.to > 0 ? 'end' : 'start';
  };

  const placings = new Map<Actor, Placing>();
  const placing = (actor: Actor, seen: Set<Actor> = new Set()): Placing => {
    const known = placings.get(actor);
    if (known) return known;
    seen.add(actor);
    const general = actor.generals.find((other) => !seen.has(other));
    const above = general ? placing(general, seen) : undefined;
    const parts = takesPart(actor);
    const wanted = parts.length > 0 ? mean(parts.map(across)) : undefined;
    const result: Placing = {
      actor,
      side: above?.side ?? sideOf(actor),
      column: above && level ? above.column + 1 : 0,
      // A pixel further, to stand behind the general one in a row.
      wanted: above && !level ? above.wanted + 1 : (wanted ?? above?.wanted ?? across(content)),
    };
    placings.set(actor, result);
    return result;
  };
  for (const actor of actors) placing(actor);

  // The actors with a position, and every free one as soon as it is placed.
  const obstacles = [...fixed].map((id) => placed.get(id)!);
  const rects = new Map<string, Rect>();
  for (const side of ['start', 'end'] as const) {
    const before = (side === 'start') !== reversed;
    const edge = level ? content.x : content.y;
    let border = before ? edge : edge + (level ? content.width : content.height);
    const onSide = [...placings.values()].filter((p) => p.side === side);
    const columns = Math.max(0, ...onSide.map((p) => p.column + 1));
    for (let column = 0; column < columns; column++) {
      const items = onSide
        .filter((p) => p.column === column)
        .sort((a, b) => a.wanted - b.wanted)
        .map((p) => ({ ...p, size: useCaseSize(p.actor.element) }));
      if (items.length === 0) continue;
      const deep = Math.max(...items.map(({ size }) => (level ? size.width : size.height)));
      const room = Math.max(
        ...items.map(({ actor }) => (level ? actor.text.width : actor.text.height)),
      );
      const gap = gaps.layer + room;
      const middle = border + (before ? -1 : 1) * (gap + deep / 2);
      border += (before ? -1 : 1) * (gap + deep);
      const lengths = items.map(({ size }) => (level ? size.height : size.width));
      const starts = spread(
        items.map(({ wanted }, i) => wanted - lengths[i]! / 2),
        lengths,
        gaps.node / 2,
      );
      items.forEach(({ actor, size }, i) => {
        const at = (main: number): Rect => ({
          x: Math.round(level ? main - size.width / 2 : starts[i]!),
          y: Math.round(level ? starts[i]! : main - size.height / 2),
          ...size,
        });
        let main = middle;
        let rect = at(main);
        // Further out where another actor stands.
        for (
          let other = obstacles.find((o) => overlaps(rect, o));
          other;
          other = obstacles.find((o) => overlaps(rect, o))
        ) {
          const half = (level ? size.width : size.height) / 2 + gaps.node / 2;
          main = before
            ? Math.floor((level ? other.x : other.y) - half) - 1
            : Math.ceil((level ? other.x + other.width : other.y + other.height) + half) + 1;
          rect = at(main);
        }
        rects.set(actor.element.id, rect);
        obstacles.push(rect);
        // The next column goes beyond what was moved out.
        border = before
          ? Math.min(border, level ? rect.x : rect.y)
          : Math.max(border, level ? rect.x + rect.width : rect.y + rect.height);
      });
    }
  }
  return rects;
}

/** Whether the straight line between two points runs through a rectangle. */
function runsThrough(from: Point, to: Point, { x, y, width, height }: Rect): boolean {
  // The share of the line, from 0 to 1, that is between both borders, in each of the two ways.
  let [first, last] = [0, 1];
  for (const [start, by, low, high] of [
    [from.x, to.x - from.x, x, x + width],
    [from.y, to.y - from.y, y, y + height],
  ] as const) {
    if (by === 0) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const a = (low - start) / by;
    const b = (high - start) / by;
    first = Math.max(first, Math.min(a, b));
    last = Math.min(last, Math.max(a, b));
  }
  return first < last;
}

/** What an actor takes part in; else what its special actors take part in. */
function takesPart(actor: Actor, seen: Set<Actor> = new Set()): Rect[] {
  seen.add(actor);
  if (actor.takesPart.length > 0) return actor.takesPart;
  return actor.specials.flatMap((other) => (seen.has(other) ? [] : takesPart(other, seen)));
}

function actorsOf({ actors, relations, placed }: Surroundings): Actor[] {
  const byId = new Map<string, Actor>(
    actors.map((element) => [
      element.id,
      { element, takesPart: [], generals: [], specials: [], to: 0, text: { width: 0, height: 0 } },
    ]),
  );
  for (const relation of relations) {
    const from = byId.get(relation.from);
    const to = byId.get(relation.to);
    const text = relationText(relation);
    for (const [actor, other] of [
      [from, relation.to],
      [to, relation.from],
    ] as const) {
      if (!actor) continue;
      const rect = placed.get(other);
      if (rect) actor.takesPart.push(rect);
      if (text) {
        const { width, height } = textSize(text);
        actor.text = {
          width: Math.max(actor.text.width, width),
          height: Math.max(actor.text.height, height),
        };
      }
    }
    if (relation.kind === 'association') {
      if (to) to.to += 1;
      if (from) from.to -= 1;
    }
    if (relation.kind === 'generalization' && from && to && from !== to) {
      from.generals.push(to);
      to.specials.push(from);
    }
  }
  return [...byId.values()];
}

/**
 * Where pieces of the given lengths start, in the order given, so that they keep `gap` between them
 * and lie as near as they can to where they are wanted: pieces that would overlap move as one.
 */
function spread(wanted: readonly number[], lengths: readonly number[], gap: number): number[] {
  interface Block {
    /** The sum of where each of its pieces would let it start. */
    sum: number;
    count: number;
    length: number;
  }
  const blocks: Block[] = [];
  const startOf = ({ sum, count }: Block) => sum / count;
  wanted.forEach((start, i) => {
    let block: Block = { sum: start, count: 1, length: lengths[i]! };
    for (
      let before = blocks.at(-1);
      before && startOf(before) + before.length + gap > startOf(block);
      before = blocks.at(-1)
    ) {
      blocks.pop();
      const offset = before.length + gap;
      block = {
        sum: before.sum + block.sum - block.count * offset,
        count: before.count + block.count,
        length: offset + block.length,
      };
    }
    blocks.push(block);
  });
  let next = 0;
  return blocks.flatMap((block) => {
    let at = startOf(block);
    return Array.from({ length: block.count }, () => {
      const start = at;
      at += lengths[next++]! + gap;
      return start;
    });
  });
}

/** The smallest rectangle around all; there is at least one. */
function union(rects: readonly Rect[]): Rect {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of rects) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
