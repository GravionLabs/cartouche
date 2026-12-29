// A line of Mermaid's flowcharts: `-->`, `-- text -->`, `-->|text|`, dotted, thick or invisible.

import type { FlowchartArrow, FlowchartLineStyle } from './model';
import { failInText } from './mermaid-shapes';
import { BLANK, type RawText, readText, SPACES, type TextCursor } from './mermaid-text';

export interface ReadLink {
  readonly style?: FlowchartLineStyle;
  readonly arrow?: FlowchartArrow;
  readonly text?: RawText;
  /** `~~~`, which only moves nodes. */
  readonly invisible?: boolean;
  /** It is longer than it has to be, which moves nodes apart. */
  readonly long: boolean;
  /** An end is a cross or a circle. */
  readonly marked: boolean;
}

// All patterns are sticky and cannot backtrack far.
const INVISIBLE = /~~~+/y;
/** A line without a text, or the end of one with a text inside. */
const LINK = /[xo<]?(?:--+[-xo>]|==+[=xo>]|-?\.+-[xo>]?)/y;
/** The start of a line with a text inside. */
const START = /([xo<]?)(--|==|-\.)\s*/y;
const PIPED = /[^[\](){}|"]*/y;
const INSIDE = /[^"]*/y;

/** Where a line starts, which ends the name of a node before it. */
export const LINE_START = /[xo<]?(?:--|==|-?\.+-|-\.)|~~~/y;

type End = 'none' | 'arrow' | 'cross' | 'circle';
const ENDS: Readonly<Record<string, End>> = { '<': 'arrow', '>': 'arrow', x: 'cross', o: 'circle' };
const endOf = (sign: string | undefined): End => ENDS[sign ?? ''] ?? 'none';

interface Drawn {
  readonly end: End;
  readonly both: boolean;
  readonly long: boolean;
}

/** What Mermaid makes of the signs: an end at the start only counts with the same one at the end. */
function drawn(signs: string): Drawn {
  const end = endOf(signs.at(-1));
  const both = end !== 'none' && endOf(signs[0]) === end;
  const dots = signs.split('.').length - 1;
  const strokes = signs.length - 1 - (both ? 1 : 0);
  return { end, both, long: (dots || strokes - 1) > 1 };
}

/** The line at the cursor, if there is one, and the space after it. */
export function readLink(cursor: TextCursor): ReadLink | undefined {
  if (cursor.match(INVISIBLE)) {
    cursor.match(BLANK);
    pipedText(cursor);
    return { invisible: true, long: false, marked: false };
  }
  const start = cursor.at;
  const signs = cursor.match(LINK)?.[0];
  if (signs !== undefined) {
    cursor.match(BLANK);
    // As Mermaid, which draws a thick line that starts with another sign than it ends as a thin one.
    const found = drawn(signs);
    const thin = signs.includes('=') && !found.both && !signs.startsWith('=');
    return link(found, thin ? '--' : signs, pipedText(cursor));
  }
  const opened = cursor.match(START);
  if (!opened) return undefined;
  const [, sign, stroke] = opened;
  const text = textInside(cursor, stroke!, start);
  const last = cursor.match(LINK)?.[0];
  if (last === undefined) cursor.fail('The end of the line is expected here');
  cursor.match(BLANK);
  const found = drawn(last);
  const first = endOf(sign);
  if (first === 'none') return link(found, stroke!, text);
  // Two ends that do not fit together are an arrow at the end.
  const same = first === found.end && !found.both;
  return link({ ...found, end: same ? first : 'arrow', both: same }, stroke!, text);
}

function link({ end, both, long }: Drawn, signs: string, text: RawText | undefined): ReadLink {
  const style = signs.includes('=') ? 'thick' : signs.includes('.') ? 'dotted' : undefined;
  const arrow = end === 'none' ? 'none' : both ? 'both' : undefined;
  return {
    ...(style && { style }),
    ...(arrow && { arrow }),
    ...(text && { text }),
    long,
    marked: end === 'cross' || end === 'circle',
  };
}

/** The text in `|…|` after a line. */
function pipedText(cursor: TextCursor): RawText | undefined {
  const start = cursor.at;
  if (!cursor.take('|')) return undefined;
  const text = readText(cursor, PIPED);
  if (!cursor.take('|')) failInText(cursor, start, 'The closing "|" is missing');
  cursor.match(SPACES);
  return text;
}

/** The text between the start and the end of a line; the cursor is then at the end. */
function textInside(cursor: TextCursor, stroke: string, start: number): RawText {
  const from = cursor.at;
  if (cursor.text[from] === '"') {
    const text = readText(cursor, INSIDE);
    cursor.match(BLANK);
    return text;
  }
  const strokes =
    stroke === '-.' ? dotsAfter(cursor.text, from) : cursor.text.indexOf(stroke, from);
  if (strokes < 0) cursor.fail('The end of the line is missing', start);
  // A sign right before the strokes belongs to them.
  const signed = strokes > from && endOf(cursor.text[strokes - 1]) !== 'none';
  const end = signed && cursor.text[strokes - 1] !== '>' ? strokes - 1 : strokes;
  const raw = cursor.text.slice(from, end);
  if (!raw.trim()) cursor.fail('The text of the line is missing', from);
  const quote = raw.indexOf('"');
  if (quote >= 0) cursor.fail('A text with quotes is in quotes as a whole', from + quote);
  cursor.at = end;
  return { raw };
}

/** Where the dots of the end of a dotted line start, with the `-` before them; else -1. */
function dotsAfter(text: string, from: number): number {
  const dots = /\.+(-?)/g;
  dots.lastIndex = from;
  for (let found = dots.exec(text); found; found = dots.exec(text)) {
    if (found[1])
      return found.index - (found.index > from && text[found.index - 1] === '-' ? 1 : 0);
  }
  return -1;
}
