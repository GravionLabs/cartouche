import { textSize } from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  formatPath,
  type DocumentPath,
  type Point,
  type Rect,
  type Size,
} from '@gravionlabs/cartouche-format';
import { withSequenceAnnotations } from './annotated-layout';
import { sequenceElements } from './elements';
import {
  type Branch,
  type Fragment,
  type InteractionRef,
  type Message,
  type Note,
  type Participant,
  type SequenceDiagram,
  type SequenceItem,
  covered,
  isFragment,
  isRef,
} from './model';
import { messageNumbers, numberedText } from './numbers';

// All in whole pixels; nothing is measured, so the same diagram gives the same layout everywhere.
/** Between the border of a head, note or frame label and its text. */
const PADDING = 8;
const MIN_HEAD_WIDTH = 120;
/** Room above the name for the figure or symbol of every kind but `participant`. */
const ICON = 32;
/** The least room between the heads of two neighbors. */
const PARTICIPANT_GAP = 40;
/** Between two entries from top to bottom. */
const ROW_GAP = 16;
/** Between a message text and its arrow. */
const ARROW_GAP = 4;
/** How far the box of a group reaches beyond the heads of its participants, and the next one from it. */
const GROUP_PADDING = 12;
const GROUP_GAP = 16;
/** How much further the box of a group reaches than one that it crosses. */
const GROUP_STEP = 4;
/** How far a message to oneself reaches out, and how high its loop is. */
const LOOP_WIDTH = 32;
const LOOP_HEIGHT = 24;
const BAR = 10;
/** How far a reference or note reaches beyond the outer lifelines it is over. */
const OVERHANG = 24;
/** The least width of a reference over one participant. */
const MIN_REF_WIDTH = 80;
/** The height of the tab with `ref` in the corner of a reference. */
export const REF_TAB = textSize('ref').height + PADDING / 2;
/** Room between the frame of a fragment and what it holds. */
const FRAME_PADDING = 12;

export interface Lifeline {
  readonly x: number;
  /** The lower border of the head. */
  readonly top: number;
  /** The end of the diagram, or the arrow that destroys the participant on every way. */
  readonly bottom: number;
}

export interface Activation {
  readonly participant: string;
  readonly rect: Rect;
}

/**
 * The places by element id (`sequence/elements.ts`): the head of each participant, each message with
 * its text, the frame of each reference and fragment, each note and the box of each group. What names something unknown has
 * none; a reference or group has one over those of its participants that there are.
 */
export interface SequenceDiagramLayout extends DiagramLayout {
  /** By participant id. */
  readonly lifelines: ReadonlyMap<string, Lifeline>;
  /** The arrow of each message by its id: two points, four for a message to oneself. */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** In the order they begin; a nested one lies to the right of the one around it. */
  readonly activations: readonly Activation[];
  /** For each fragment by element id, the height of the line above each further branch. */
  readonly dividers: ReadonlyMap<string, readonly number[]>;
}

/** An activation while the messages are walked through. */
interface Bar {
  readonly participant: string;
  readonly depth: number;
  readonly start: number;
  end?: number;
}

/** What is placed from top to bottom: its heights are known, its places across not yet. */
type Row =
  | {
      readonly type: 'message';
      readonly message: Message;
      readonly top: number;
      readonly y: number;
      readonly text: Size;
      /** Whether there is a text to draw: that of the message or its number. */
      readonly labelled: boolean;
      /** Where the arrow starts and ends, relative to its lifelines. */
      readonly start: number;
      readonly end: number;
      readonly creates: boolean;
    }
  | {
      readonly type: 'ref';
      readonly id: string;
      /** The participants at the left and right end. */
      readonly left: string;
      readonly right: string;
      readonly top: number;
      readonly height: number;
      /** The least width; over one participant, the width. */
      readonly width: number;
    }
  | {
      readonly type: 'note';
      readonly elementId: string;
      /** The participants at the left and right end; the same one for a note at one. */
      readonly left: string;
      readonly right: string;
      readonly top: number;
      /** Over several participants, the width is the least one. */
      readonly size: Size;
      /** From the lifeline, for a note at one participant. */
      readonly offset: number;
    }
  | {
      readonly type: 'fragment';
      readonly elementId: string;
      readonly top: number;
      readonly height: number;
      readonly labelWidth: number;
      readonly dividers: readonly number[];
      readonly rows: readonly Row[];
    };

/**
 * Places a sequence diagram: the order in the file alone says where everything is. A message or a
 * branch, named by its list of messages, in `ghosts` has its place but no effect: it opens and closes
 * no activation and creates and destroys nobody. A comparison draws with them what is no longer there.
 *
 * The notes and frames of `annotations` come last and move nothing.
 */
export function layoutSequenceDiagram(
  diagram: SequenceDiagram,
  ghosts: ReadonlySet<SequenceItem | Branch['messages']> = new Set(),
): SequenceDiagramLayout {
  const participants = new Map(diagram.participants.map((p, i) => [p.id, i]));
  const heads = diagram.participants.map(headSize);
  const { boxes, height: groupHeight } = groupBoxes(diagram, participants);
  /** The lower border of the heads, which stand below the names of the groups. */
  const headBottom = groupHeight + Math.max(0, ...heads.map(({ height }) => height));

  // Participants and messages are named by their id, fragments and notes by their path.
  const names = new Map(
    sequenceElements(diagram).map(({ elementId, path }) => [formatPath(path), elementId]),
  );
  const nameOf = (path: DocumentPath) => names.get(formatPath(path))!;

  const messageIds = new Set<string>();
  const numbers = messageNumbers(diagram, ghosts);
  const creating = creations(diagram.messages, participants, messageIds, ghosts);
  const notes = new Map<string | undefined, { note: Note; elementId: string }[]>();
  diagram.notes?.forEach((note, i) => {
    if (!note.on.some((id) => participants.has(id))) return;
    if (note.after !== undefined && !messageIds.has(note.after)) return;
    const entry = { note, elementId: nameOf(['notes', i]) };
    const list = notes.get(note.after);
    if (list) list.push(entry);
    else notes.set(note.after, [entry]);
  });

  /** For each participant, what its lifeline has to be away from one to its left at least. */
  const apart = diagram.participants.map((_, i) =>
    i === 0
      ? []
      : [{ from: i - 1, by: (heads[i - 1]!.width + heads[i]!.width) / 2 + PARTICIPANT_GAP }],
  );
  /** How far a participant reaches from its lifeline, with the box of a group that ends there. */
  const reach = (index: number, side: 'left' | 'right') =>
    Math.max(
      heads[index]!.width / 2,
      ...boxes.filter((box) => box[side] === index).map((box) => reachOf(box, heads, side)),
    );
  if (boxes.length > 0) {
    apart.forEach((constraints, i) => {
      if (i === 0) return;
      const by = reach(i - 1, 'right') + GROUP_GAP + reach(i, 'left');
      constraints.push({ from: i - 1, by });
    });
    for (const box of boxes) {
      const { left, right, width } = box;
      const by = width - reachOf(box, heads, 'left') - reachOf(box, heads, 'right');
      if (left < right) apart[right]!.push({ from: left, by });
    }
  }
  /** Room to the right of a lifeline, up to the next one. */
  const roomRight = (index: number, width: number) =>
    apart[index + 1]?.push({ from: index, by: width + PADDING });

  const bars: Bar[] = [];
  const stacks = new Map<string, readonly Bar[]>(diagram.participants.map((p) => [p.id, []]));
  const destroyed = new Map<string, number>();
  let y = headBottom + ROW_GAP;

  const open = (participant: string, start: number) => {
    const stack = stacks.get(participant)!;
    const bar: Bar = { participant, depth: stack.length, start };
    bars.push(bar);
    stacks.set(participant, [...stack, bar]);
  };
  const close = (bar: Bar, at: number) => {
    bar.end = Math.max(bar.end ?? at, at);
  };
  /** The border of the innermost activation on one side (1 right, -1 left), from the lifeline. */
  const border = (participant: string, side: 1 | -1) => {
    const depth = stacks.get(participant)!.length;
    return depth === 0 ? 0 : ((depth - 1) * BAR) / 2 + (side * BAR) / 2;
  };

  /** Room for a box over the lifelines from `left` to `right`, when these are two. */
  const roomAcross = (left: number, right: number, width: number) =>
    apart[right]!.push({ from: left, by: width - 2 * OVERHANG });

  const placeNotes = (after: string | undefined, rows: Row[]) => {
    for (const { note, elementId } of notes.get(after) ?? []) {
      const text = textSize(note.text);
      const size = { width: text.width + 2 * PADDING, height: text.height + 2 * PADDING };
      const at = covered(diagram.participants, note.on);
      const [left, right] = [at[0]!.id, at.at(-1)!.id];
      let offset = 0;
      if (left === right) {
        offset = border(left, 1) + PADDING;
        roomRight(participants.get(left)!, offset + size.width);
      } else {
        roomAcross(participants.get(left)!, participants.get(right)!, size.width);
      }
      rows.push({ type: 'note', elementId, left, right, top: y, size, offset });
      y += size.height + ROW_GAP;
    }
  };

  const placeMessage = (message: Message, rows: Row[]) => {
    const { id, from, to, kind } = message;
    const source = participants.get(from);
    const target = participants.get(to);
    if (source === undefined || target === undefined) return;
    const label = numberedText(message.text ?? '', numbers.get(id));
    const text = textSize(label);
    const textRoom = text.height + ARROW_GAP;
    const top = y;
    const self = from === to;
    const creates = creating.has(id);
    const half = creates ? heads[target]!.height / 2 : 0;
    const arrow = self ? top : top + Math.max(textRoom, half);
    const side = self || target > source ? 1 : -1;

    const start = border(from, side);
    const real = !ghosts.has(message);
    // A reply ends the innermost activation of its sender.
    if (kind === 'reply' && real) {
      const stack = stacks.get(from)!;
      const bar = stack.at(-1);
      if (bar) {
        close(bar, arrow);
        stacks.set(from, stack.slice(0, -1));
      }
    }
    const back = self ? top + LOOP_HEIGHT : arrow;
    // A created participant can be active only below its head, where its lifeline starts.
    if (message.activate && real) open(to, back + half);
    const end = border(to, self || side < 0 ? 1 : -1);
    if (kind === 'destroy' && real) {
      for (const bar of stacks.get(to)!) close(bar, back);
      stacks.set(to, []);
      destroyed.set(to, back);
    }

    if (self) {
      roomRight(source, Math.max(start, end) + LOOP_WIDTH + PADDING + text.width);
      y = top + Math.max(LOOP_HEIGHT, text.height);
    } else {
      const [left, right] = source < target ? [source, target] : [target, source];
      const headRoom = creates ? heads[target]!.width / 2 : 0;
      apart[right]!.push({
        from: left,
        by: text.width + 2 * PADDING + Math.abs(start) + Math.abs(end) + headRoom,
      });
      y = arrow + half;
    }
    y += ROW_GAP;
    const labelled = label !== '';
    rows.push({ type: 'message', message, top, y: arrow, text, labelled, start, end, creates });
  };

  const placeRef = ({ id, ref, over }: InteractionRef, rows: Row[]) => {
    const at = covered(diagram.participants, over);
    const [first] = at;
    if (!first) return;
    const last = at.at(-1)!;
    const text = textSize(ref);
    const width = Math.max(MIN_REF_WIDTH, text.width + 2 * PADDING);
    const height = REF_TAB + text.height + PADDING;
    const [left, right] = [participants.get(first.id)!, participants.get(last.id)!];
    if (left === right) {
      // Centered on the one lifeline: it needs room to both sides.
      if (left > 0) apart[left]!.push({ from: left - 1, by: width / 2 + PADDING });
      roomRight(left, width / 2);
    } else {
      roomAcross(left, right, width);
    }
    rows.push({ type: 'ref', id, left: first.id, right: last.id, top: y, height, width });
    y += height + ROW_GAP;
  };

  const placeFragment = (fragment: Fragment, path: DocumentPath, rows: Row[]) => {
    const top = y;
    const head = textSize(
      fragment.label ? `${fragment.fragment} [${fragment.label}]` : fragment.fragment,
    );
    let labelWidth = head.width;
    y += head.height + PADDING + ROW_GAP;

    const inner: Row[] = [];
    const dividers: number[] = [];
    const further = fragment.else ?? [];
    const branches = [fragment.messages, ...further.map(({ messages }) => messages)];
    /** Places a branch, below a line of its own when it is not the first. */
    const place = (i: number) => {
      if (i === 0) {
        walk(fragment.messages, [...path, 'messages'], inner);
        return;
      }
      const branch = further[i - 1]!;
      dividers.push(y);
      const label = textSize(branch.label ? `[${branch.label}]` : '');
      labelWidth = Math.max(labelWidth, label.width);
      y += label.height + PADDING + ROW_GAP;
      walk(branch.messages, [...path, 'else', i - 1, 'messages'], inner);
    };
    // The first branch of a `critical` always runs: its options start from what is there after it,
    // and none of them has to run.
    const always =
      fragment.fragment === 'critical' ? branches.findIndex((branch) => !ghosts.has(branch)) : -1;
    for (let i = 0; i <= always; i++) place(i);
    const before = new Map(stacks);
    /** Those a branch of a `par` around this fragment has already ended. */
    const over = new Set([...before.values()].flat().filter((bar) => bar.end !== undefined));
    const destroyedBefore = new Map(destroyed);
    /** In how many branches each activation from before was ended. */
    const ended = new Map<Bar, number>();
    /** For each participant, the arrows that destroy it, one for each branch that does. */
    const destructions = new Map<string, number[]>();
    // Each branch starts with what was there before the fragment, and what one of them begins ends
    // with it.
    const finish = () => {
      for (const [participant, stack] of before) {
        const now = new Set(stacks.get(participant));
        for (const bar of stacks.get(participant)!) if (!stack.includes(bar)) close(bar, y);
        for (const bar of stack) {
          if (!now.has(bar)) ended.set(bar, (ended.get(bar) ?? 0) + 1);
        }
      }
      for (const [participant, at] of destroyed) {
        if (destroyedBefore.get(participant) === at) continue;
        destructions.set(participant, [...(destructions.get(participant) ?? []), at]);
      }
    };
    const rewind = () => {
      for (const [participant, stack] of before) stacks.set(participant, stack);
      destroyed.clear();
      for (const [participant, at] of destroyedBefore) destroyed.set(participant, at);
    };
    for (let i = always + 1; i < branches.length; i++) {
      if (i > 0) {
        finish();
        rewind();
      }
      place(i);
    }
    // What follows can also be reached past an `opt` without `else`, and never through a `break`.
    const real = branches.filter((branch) => !ghosts.has(branch)).length;
    const passed = fragment.fragment === 'break' || (fragment.fragment === 'opt' && real <= 1);
    if (passed || further.length > 0) {
      finish();
      rewind();
      // The branches of a `par` all run, so one of them is enough; any other exclude each other.
      const needed = passed ? Infinity : fragment.fragment === 'par' ? 1 : real;
      for (const [participant, stack] of before) {
        const open = stack.filter((bar) => (ended.get(bar) ?? 0) < needed);
        for (const bar of open) if (!over.has(bar)) delete bar.end;
        stacks.set(participant, open);
      }
      for (const [participant, arrows] of destructions) {
        if (arrows.length >= needed) destroyed.set(participant, Math.max(...arrows));
      }
    }

    rows.push({
      type: 'fragment',
      elementId: nameOf(path),
      top,
      height: y - top,
      labelWidth,
      dividers,
      rows: inner,
    });
    y += ROW_GAP;
  };

  const walk = (items: readonly SequenceItem[], at: DocumentPath, rows: Row[]): void => {
    items.forEach((item, i) => {
      if (isFragment(item)) {
        placeFragment(item, [...at, i], rows);
      } else {
        if (isRef(item)) placeRef(item, rows);
        else placeMessage(item, rows);
        placeNotes(item.id, rows);
      }
    });
  };

  const rows: Row[] = [];
  placeNotes(undefined, rows);
  walk(diagram.messages, ['messages'], rows);

  // Across: each lifeline as far left as what is to its left allows.
  const xs: number[] = [];
  apart.forEach((constraints, i) => {
    xs[i] = constraints.reduce(
      (x, { from, by }) => Math.max(x, xs[from]! + by),
      i === 0 ? heads[0]!.width / 2 : 0,
    );
  });
  const xOf = (participant: string) => xs[participants.get(participant)!]!;

  const elements = new Map<string, Rect>();
  const routes = new Map<string, readonly Point[]>();
  const dividers = new Map<string, readonly number[]>();
  /** The head of each participant; a `create` message moves it down to its arrow. */
  const headTops = new Map(
    diagram.participants.map((p, i) => [p.id, headBottom - heads[i]!.height]),
  );
  const head = (id: string): Rect => {
    const size = heads[participants.get(id)!]!;
    return { x: xOf(id) - size.width / 2, y: headTops.get(id)!, ...size };
  };

  /** A box centered over its lifelines, at least `width` wide. */
  const across = (from: string, to: string, width: number) => {
    const [left, right] = [xOf(from), xOf(to)];
    const span = right - left + (from === to ? 0 : 2 * OVERHANG);
    const taken = Math.max(span, width);
    return { x: (left + right - taken) / 2, width: taken };
  };

  /** Draws a row and returns the room it takes, for the frame around it. */
  const settle = (row: Row): Rect => {
    if (row.type === 'note') {
      const at =
        row.left === row.right
          ? { x: xOf(row.left) + row.offset, width: row.size.width }
          : across(row.left, row.right, row.size.width);
      const rect = { ...at, y: row.top, height: row.size.height };
      elements.set(row.elementId, rect);
      return rect;
    }
    if (row.type === 'ref') {
      const rect = { ...across(row.left, row.right, row.width), y: row.top, height: row.height };
      elements.set(row.id, rect);
      return rect;
    }
    if (row.type === 'fragment') {
      const inside = row.rows.map(settle);
      // A fragment without content spans all lifelines.
      const content = union(
        inside.length > 0
          ? inside
          : [xs[0] ?? 0, xs.at(-1) ?? 0].map((x) => ({ x, y: row.top, width: 0, height: 0 })),
      );
      const x = content.x - FRAME_PADDING;
      const width = Math.max(content.width + 2 * FRAME_PADDING, row.labelWidth + 2 * PADDING);
      const rect = { x, y: row.top, width, height: row.height };
      elements.set(row.elementId, rect);
      dividers.set(row.elementId, row.dividers);
      return rect;
    }
    const { id, from, to } = row.message;
    const start = xOf(from) + row.start;
    let end = xOf(to) + row.end;
    let created: Rect | undefined;
    if (row.creates) {
      const size = heads[participants.get(to)!]!;
      headTops.set(to, row.y - size.height / 2);
      created = head(to);
      end = start < end ? created.x : created.x + created.width;
    }
    let rect: Rect;
    if (from === to) {
      const out = Math.max(start, end) + LOOP_WIDTH;
      routes.set(id, [
        { x: start, y: row.y },
        { x: out, y: row.y },
        { x: out, y: row.y + LOOP_HEIGHT },
        { x: end, y: row.y + LOOP_HEIGHT },
      ]);
      const x = Math.min(start, end);
      rect = {
        x,
        y: row.top,
        width: out + (row.labelled ? PADDING + row.text.width : 0) - x,
        height: Math.max(LOOP_HEIGHT, row.text.height),
      };
    } else {
      routes.set(id, [
        { x: start, y: row.y },
        { x: end, y: row.y },
      ]);
      const height = row.text.height + ARROW_GAP;
      rect = {
        x: Math.min(start, end),
        y: row.y - height,
        width: Math.abs(end - start),
        height,
      };
    }
    elements.set(id, rect);
    return created ? union([rect, created]) : rect;
  };
  const taken = rows.map(settle);

  const bottomLine = y;
  const lifelines = new Map<string, Lifeline>(
    diagram.participants.map(({ id }) => {
      const rect = head(id);
      elements.set(id, rect);
      const top = rect.y + rect.height;
      return [id, { x: xOf(id), top, bottom: Math.max(top, destroyed.get(id) ?? bottomLine) }];
    }),
  );
  for (const box of boxes) {
    const x = xs[box.left]! - reachOf(box, heads, 'left');
    const right = xs[box.right]! + reachOf(box, heads, 'right');
    const bottom = bottomLine + PADDING + box.level * GROUP_STEP;
    elements.set(box.id, { x, y: box.top, width: right - x, height: bottom - box.top });
  }
  const activations = bars.map(({ participant, depth, start, end }) => ({
    participant,
    rect: {
      x: xOf(participant) - BAR / 2 + (depth * BAR) / 2,
      y: start,
      width: BAR,
      height: (end ?? bottomLine) - start,
    },
  }));

  const bounds = union([
    ...taken,
    ...elements.values(),
    ...activations.map(({ rect }) => rect),
    ...[...lifelines.values()].map(({ x, bottom }) => ({ x, y: bottom, width: 0, height: 0 })),
  ]);
  // Frames reach further left than the first head: move everything so that the diagram starts at 0.
  const dx = -bounds.x;
  const move = (rect: Rect): Rect => ({ ...rect, x: rect.x + dx });
  const layout: SequenceDiagramLayout = {
    bounds: participants.size > 0 || elements.size > 0 ? move(bounds) : union([]),
    // In the order of the file, whatever was placed first.
    elements: new Map(
      [...names.values()].flatMap((name) => {
        const rect = elements.get(name);
        return rect ? [[name, move(rect)] as const] : [];
      }),
    ),
    lifelines: new Map(
      [...lifelines].map(([id, line]) => [id, { ...line, x: line.x + dx }] as const),
    ),
    routes: new Map(
      [...routes].map(([id, points]) => [id, points.map(({ x, y }) => ({ x: x + dx, y }))]),
    ),
    activations: activations.map(({ participant, rect }) => ({ participant, rect: move(rect) })),
    dividers,
  };
  const { annotations } = diagram;
  return annotations ? withSequenceAnnotations(layout, diagram, annotations) : layout;
}

/** The box of a group before its place across is known. */
interface GroupBox {
  readonly id: string;
  /** The places of its first and last participant. */
  readonly left: number;
  readonly right: number;
  /** The least width, for its name. */
  readonly width: number;
  /** How many boxes that it crosses are inside of it. */
  readonly level: number;
  readonly top: number;
}

/**
 * The boxes of the groups that have a known participant, and the height their names take above the
 * heads. Boxes cross only where the groups have a mistake, or in a comparison: each then lies around
 * the earlier ones, so that every name can be read.
 */
function groupBoxes(
  { participants, groups = [] }: SequenceDiagram,
  places: ReadonlyMap<string, number>,
): { boxes: readonly GroupBox[]; height: number } {
  const spans: (Omit<GroupBox, 'top'> & { readonly height: number })[] = [];
  for (const { id, name, participants: members } of groups) {
    const at = covered(participants, members);
    if (at.length === 0) continue;
    const [left, right] = [places.get(at[0]!.id)!, places.get(at.at(-1)!.id)!];
    const crossed = spans.filter((other) => left <= other.right && other.left <= right);
    const level = Math.max(-1, ...crossed.map((other) => other.level)) + 1;
    const text = textSize(name);
    const width = text.width + 2 * PADDING;
    spans.push({ id, left, right, width, level, height: text.height + PADDING });
  }
  if (spans.length === 0) return { boxes: [], height: 0 };
  // One row of names for each level, the outermost at the top.
  const tops: number[] = [];
  let height = 0;
  for (let level = Math.max(...spans.map((span) => span.level)); level >= 0; level--) {
    tops[level] = height;
    height += Math.max(...spans.filter((s) => s.level === level).map((s) => s.height));
  }
  return {
    boxes: spans.map((span) => ({ ...span, top: tops[span.level]! })),
    height: height + PADDING / 2,
  };
}

/** How far the box of a group reaches beyond the lifeline of its first or last participant. */
function reachOf(box: GroupBox, heads: readonly Size[], side: 'left' | 'right'): number {
  const beyond = heads[box[side]]!.width / 2 + GROUP_PADDING + box.level * GROUP_STEP;
  // Over one participant, the name alone may need more.
  return box.left === box.right ? Math.max(beyond, box.width / 2) : beyond;
}

/**
 * The `create` messages that bring their receiver into being: those that are the first to reach it.
 * Also collects the ids of all messages.
 */
function creations(
  items: readonly SequenceItem[],
  participants: ReadonlyMap<string, number>,
  ids: Set<string>,
  ghosts: ReadonlySet<SequenceItem | Branch['messages']>,
): ReadonlySet<string> {
  const seen = new Set<string>();
  const result = new Set<string>();
  const walk = (list: readonly SequenceItem[]) => {
    for (const item of list) {
      if (isFragment(item)) {
        walk(item.messages);
        item.else?.forEach((branch) => walk(branch.messages));
        continue;
      }
      ids.add(item.id);
      if (isRef(item)) {
        // It takes part in what it is over, so none of them is created later.
        if (!ghosts.has(item)) for (const end of item.over) seen.add(end);
        continue;
      }
      const { id, from, to, kind } = item;
      if (ghosts.has(item) || !participants.has(from) || !participants.has(to)) continue;
      seen.add(from);
      if (kind === 'create' && !seen.has(to)) result.add(id);
      seen.add(to);
    }
  };
  walk(items);
  return result;
}

function headSize({ name, kind }: Participant): Size {
  const text = textSize(name);
  return {
    width: Math.max(MIN_HEAD_WIDTH, text.width + 2 * PADDING),
    height: text.height + 2 * PADDING + (kind === 'participant' ? 0 : ICON),
  };
}

/** The smallest rectangle around all; an empty one at the origin for none. */
function union(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of rects) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
