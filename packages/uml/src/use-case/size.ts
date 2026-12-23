import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Rect, Size } from '@gravionlabs/cartouche-format';
import type { UseCaseElement } from './model';

// The room an element takes, from the fixed estimate of `textSize`. In pixels.
const LINE = textSize('x').height;
const PADDING_X = 12;
const PADDING_Y = 8;
/** How many characters a line of the name of a use case has, unless a word is longer. */
const WRAP = 18;
const MIN_ELLIPSE = { width: 120, height: 52 };
/** The room between the name of a use case and its ellipse, before that is made round. */
const INSIDE = { width: 8, height: 4 };
/** The stick figure of an actor: `ACTOR_FIGURE`, twice as large. */
const FIGURE = { width: 32, height: 48, scale: 2 };
/** The least an empty system takes, without its heading. */
const EMPTY_SYSTEM = { width: 200, height: 80 };

/** The measures an element is made of, for whoever draws it. */
export const USE_CASE_CARD = {
  line: LINE,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
  figure: FIGURE,
} as const;

/** The name of a use case in lines: broken between words where a line would get too long. */
export function useCaseLines(name: string): string[] {
  return name.split('\n').flatMap((line) => {
    const lines: string[] = [];
    for (const word of line.split(' ')) {
      const last = lines.at(-1);
      if (last !== undefined && Array.from(`${last} ${word}`).length <= WRAP) {
        lines[lines.length - 1] = `${last} ${word}`;
      } else {
        lines.push(word);
      }
    }
    return lines;
  });
}

/** The rows below the figure of an actor: its stereotype and below it its name. */
export function actorTexts({ name, stereotype }: UseCaseElement): {
  readonly stereotype: readonly string[];
  readonly name: readonly string[];
} {
  return {
    stereotype: stereotype ? `«${stereotype}»`.split('\n') : [],
    name: name.split('\n'),
  };
}

/** An even number, so that the middle is a whole pixel. */
const even = (value: number): number => 2 * Math.ceil(value / 2);

/**
 * The size of an element. For a system that use cases lie in (`holds`) it is the least it takes: its
 * height is that of its heading.
 */
export function useCaseSize(element: UseCaseElement, holds = false): Size {
  if (element.type === 'system') {
    const name = textSize(element.name);
    const width = even(name.width + 2 * PADDING_X);
    const height = name.height + 2 * PADDING_Y;
    return holds
      ? { width, height }
      : { width: Math.max(EMPTY_SYSTEM.width, width), height: height + EMPTY_SYSTEM.height };
  }
  if (element.type === 'actor') {
    const texts = actorTexts(element);
    const rows = [...texts.stereotype, ...texts.name];
    return {
      width: Math.max(FIGURE.width, even(textSize(rows.join('\n')).width + 8)),
      height: FIGURE.height + rows.length * LINE,
    };
  }
  // The ellipse through the corners of a box of these sides has sides √2 times as long.
  const text = textSize(useCaseLines(element.name).join('\n'));
  return {
    width: Math.max(MIN_ELLIPSE.width, even((text.width + INSIDE.width) * Math.SQRT2)),
    height: Math.max(MIN_ELLIPSE.height, even((text.height + INSIDE.height) * Math.SQRT2)),
  };
}

/** The room of the rows below the figure of an actor, as wide as the longest one. */
export function actorRows(element: UseCaseElement, { x, y, width, height }: Rect): Rect {
  const texts = actorTexts(element);
  const room = textSize([...texts.stereotype, ...texts.name].join('\n')).width;
  return {
    x: x + (width - room) / 2,
    y: y + FIGURE.height,
    width: room,
    height: height - FIGURE.height,
  };
}

/** The room of the figure of an actor in its rectangle. */
export const actorFigure = ({ x, y, width }: Rect): Rect => ({
  x: x + (width - FIGURE.width) / 2,
  y,
  width: FIGURE.width,
  height: FIGURE.height,
});
