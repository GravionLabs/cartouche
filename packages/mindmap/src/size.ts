import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { MindMapNode } from './model';

// The room a node takes, from the fixed estimate of `textSize`. In pixels.
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 48;
/** A longer line of a text is broken into several, so that a map stays readable. */
const MAX_CHARACTERS = 32;

/** The measures of the card of a node that its size is made of, for whoever draws it. */
export const NODE_CARD = {
  line: textSize('x').height,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
} as const;

/**
 * The lines a text is shown in: its own lines, each broken at a space where it is longer than 32
 * characters, or within a word that is longer by itself. Blank lines before and after are left out.
 * Characters are counted as code points.
 */
export function nodeLines(text: string): readonly string[] {
  const lines: string[] = [];
  for (const line of text.split(/\r\n|\r|\n/)) {
    const characters = Array.from(line.replace(/\s/g, ' ').trimEnd());
    let start = 0;
    while (characters.length - start > MAX_CHARACTERS) {
      // One more than fits: the space that ends a full line.
      const next = characters.slice(start, start + MAX_CHARACTERS + 1);
      const space = next.lastIndexOf(' ');
      // Without a space behind some text, the word is cut; an indentation alone is no line.
      const at = next.slice(0, Math.max(space, 0)).some((c) => c !== ' ') ? space : MAX_CHARACTERS;
      lines.push(next.slice(0, at).join('').trimEnd());
      start += at;
      while (characters[start] === ' ') start += 1;
    }
    lines.push(characters.slice(start).join(''));
  }
  const first = lines.findIndex((line) => line !== '');
  if (first < 0) return [''];
  let end = lines.length;
  while (lines[end - 1] === '') end -= 1;
  return lines.slice(first, end);
}

/** The size of the card of a node. */
export function nodeSize({ text }: MindMapNode): Size {
  const lines = nodeLines(text);
  // Not `textSize` of the whole: a text can have more lines than a call takes arguments.
  const width = lines.reduce((widest, line) => Math.max(widest, textSize(line).width), 0);
  return {
    width: Math.max(MIN_WIDTH, width + 2 * PADDING_X),
    height: lines.length * NODE_CARD.line + 2 * PADDING_Y,
  };
}
