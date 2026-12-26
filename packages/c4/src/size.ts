// The room an element takes and the texts on it, from the fixed estimate of `textSize`. In pixels.

import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { C4Element, C4ElementType, C4Relation } from './model';

/** How an element is drawn; also what the legend tells apart. */
export type C4Look = 'person' | 'system' | 'application' | 'database' | 'queue' | 'boundary';

/** The measures an element is made of, for whoever draws it. */
export const C4_CARD = {
  line: textSize('x').height,
  paddingX: 14,
  paddingY: 10,
  minWidth: 160,
  /** The characters of a row of a card, after which it is wrapped. */
  wrap: 26,
  /** The same for a label: narrower, so that it stays at its line. */
  labelWrap: 18,
  /** The half height of the ellipses of a database. */
  lid: 10,
  /** The half width of the ends of a queue. */
  cap: 12,
  /** The radius of the corners of a person. */
  round: 16,
  /** The title bar of an application. */
  bar: 14,
  /** The room of the figure of a person. */
  figure: 34,
} as const;

/** An element with others inside is a frame, whatever its type. */
export function lookOf({ type, shape }: C4Element, holds = false): C4Look {
  if (holds || type === 'boundary') return 'boundary';
  return type === 'container' ? (shape ?? 'application') : type;
}

/** What a look takes of a card beside its texts. */
export function insetsOf(look: C4Look): {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
} {
  const none = { top: 0, bottom: 0, left: 0, right: 0 };
  const { bar, lid, cap, figure } = C4_CARD;
  if (look === 'person') return { ...none, top: figure };
  if (look === 'application') return { ...none, top: bar };
  if (look === 'database') return { ...none, top: 2 * lid, bottom: lid / 2 };
  if (look === 'queue') return { ...none, left: cap, right: 2 * cap };
  return none;
}

/** The lines of a text, broken between words so that no row is longer than `length` characters. */
export function wrap(text: string, length: number = C4_CARD.wrap): string[] {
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

const TYPES: Readonly<Record<C4ElementType, string>> = {
  person: 'Person',
  system: 'Software system',
  container: 'Container',
  boundary: 'Boundary',
};

export interface C4Texts {
  readonly name: readonly string[];
  /** The type in brackets, with the technology of a container. */
  readonly type: readonly string[];
  readonly description: readonly string[];
}

/** The rows of an element. A frame around others has no description, only its heading. */
export function c4Texts(element: C4Element, holds = false): C4Texts {
  const { type, name, technology, description } = element;
  return {
    name: wrap(name),
    type: wrap(`[${TYPES[type]}${technology ? `: ${technology}` : ''}]`),
    description: holds ? [] : wrap(description ?? ''),
  };
}

/**
 * The size of an element. For one that others lie in (`holds`) it is the least it takes: its height
 * is that of its heading.
 */
export function c4Size(element: C4Element, holds = false): Size {
  const { line, paddingX, paddingY, minWidth } = C4_CARD;
  const texts = c4Texts(element, holds);
  const rows = [...texts.name, ...texts.type, ...texts.description];
  const { top, bottom, left, right } = insetsOf(lookOf(element, holds));
  const width = textSize(rows.join('\n')).width + 2 * paddingX + left + right;
  return {
    width: holds ? width : Math.max(minWidth, width),
    height: rows.length * line + 2 * paddingY + top + bottom,
  };
}

/** The label of a relation: its text and below it its technology in brackets; empty for neither. */
export const c4Label = ({ text, technology }: C4Relation): string =>
  [text ?? '', technology ? `[${technology}]` : '']
    .flatMap((part) => wrap(part, C4_CARD.labelWrap))
    .join('\n');
