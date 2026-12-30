// A fixed estimate of the room a text takes, for every kind of diagram: editor, SVG and command line have
// to agree, and only one of them has a DOM. In pixels.

import type { Size } from '@gravionlabs/cartouche-format';

const CHARACTER = 8;
/** An East Asian wide or full-width character and an emoji: about one em, so two of `CHARACTER`. */
const WIDE = 2 * CHARACTER;
const LINE = 18;

// The blocks of the wide (`W`) and full-width (`F`) characters of Unicode's `EastAsianWidth.txt`, roughly:
// a regular expression has no property for it. Emoji outside of them are told by their own properties.
const EAST_ASIAN_WIDE =
  /^[\u{1100}-\u{115f}\u{2329}\u{232a}\u{2e80}-\u{303e}\u{3041}-\u{a4cf}\u{a960}-\u{a97f}\u{ac00}-\u{d7a3}\u{f900}-\u{faff}\u{fe10}-\u{fe19}\u{fe30}-\u{fe6f}\u{ff01}-\u{ff60}\u{ffe0}-\u{ffe6}\u{16fe0}-\u{18d8f}\u{1aff0}-\u{1b2ff}\u{1d300}-\u{1d376}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}]/u;
/** Drawn as a picture by itself, or because the selector U+FE0F asks for it: `⚠️`, `1️⃣`. */
const EMOJI = /\p{Emoji_Presentation}|\p{Emoji}\u{fe0f}/u;
/** Below U+0300 every character is narrow and a grapheme of its own: spares Latin text the segmenting. */
const LATIN = /^[\0-\u{2ff}]*$/u;

const segmenter = new Intl.Segmenter();

/** The characters of a line as a reader sees them (graphemes), each with the room it takes. */
export function characters(line: string): readonly { text: string; width: number }[] {
  if (LATIN.test(line)) return Array.from(line, (text) => ({ text, width: CHARACTER }));
  return Array.from(segmenter.segment(line), ({ segment }) => ({
    text: segment,
    width: EAST_ASIAN_WIDE.test(segment) || EMOJI.test(segment) ? WIDE : CHARACTER,
  }));
}

const lineWidth = (line: string): number =>
  characters(line).reduce((sum, { width }) => sum + width, 0);

/**
 * The room a text of one or more lines takes. Characters are counted as graphemes; East Asian wide and
 * full-width characters and emoji take twice the width of others.
 */
export function textSize(text: string): Size {
  const lines = text.split('\n');
  return {
    // Not `Math.max(...widths)`: a text can have more lines than a call takes arguments.
    width: lines.reduce((widest, line) => Math.max(widest, lineWidth(line)), 0),
    height: lines.length * LINE,
  };
}

/** The lines of a text, broken between words so that no row is longer than `length` characters. */
export function wrapText(text: string, length: number): string[] {
  const rows: string[] = [];
  for (const line of text.split('\n')) {
    let row: string[] = [];
    for (const word of line.split(/\s+/).filter(Boolean)) {
      const characters = Array.from(word);
      if (row.length > 0 && row.length + 1 + characters.length <= length) {
        row.push(' ', ...characters);
        continue;
      }
      if (row.length > 0) rows.push(row.join(''));
      // A word longer than a row is cut into rows.
      while (characters.length > length) {
        rows.push(characters.splice(0, length).join(''));
      }
      row = characters;
    }
    if (row.length > 0) rows.push(row.join(''));
  }
  return rows;
}
