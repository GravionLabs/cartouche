// A fixed estimate of the room a text takes, for every kind of diagram: editor, SVG and command line have
// to agree, and only one of them has a DOM. In pixels.

import type { Size } from '@gravionlabs/cartouche-format';

const CHARACTER = 8;
const LINE = 18;

/** The room a text of one or more lines takes. Characters are counted as code points. */
export function textSize(text: string): Size {
  const lines = text.split('\n');
  return {
    width: Math.max(...lines.map((line) => Array.from(line).length)) * CHARACTER,
    height: lines.length * LINE,
  };
}
