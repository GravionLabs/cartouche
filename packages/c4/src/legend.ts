// The legend: what the types, shapes and styles of a diagram mean.

import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { C4Element } from './model';
import { type C4Look, lookOf } from './size';

/** The measures of the legend, for whoever draws it. */
export const C4_LEGEND = {
  padding: 12,
  row: 34,
  /** The sample of a look, left of its name. */
  swatch: { width: 40, height: 28 },
  /** Between a sample and its name. */
  gap: 10,
  /** Between the diagram and the legend. */
  margin: 32,
  title: 'Legend',
} as const;

const NAMES: Readonly<Record<C4Look, string>> = {
  person: 'Person',
  system: 'Software system',
  application: 'Container: application',
  database: 'Container: database',
  queue: 'Container: queue',
  boundary: 'Boundary',
};
const EXTERNAL = 'External element';

export interface C4LegendEntry {
  readonly look: C4Look;
  /** The sample of the style of external elements. */
  readonly external: boolean;
  readonly text: string;
}

/** One entry for each look the elements have, and one for external elements if there are any. */
export function legendEntries(
  elements: readonly C4Element[],
  holds: (id: string) => boolean,
): C4LegendEntry[] {
  const used = new Set(elements.map((element) => lookOf(element, holds(element.id))));
  const entries = (Object.keys(NAMES) as C4Look[])
    .filter((look) => used.has(look))
    .map((look) => ({ look, external: false, text: NAMES[look] }));
  if (elements.some(({ external }) => external)) {
    entries.push({ look: 'system', external: true, text: EXTERNAL });
  }
  return entries;
}

export interface C4Legend {
  /** The room of the whole legend. */
  readonly box: Rect;
  readonly entries: readonly C4LegendEntry[];
}

/** The legend with its top left corner at a point; its title takes the first row. */
export function legendAt({ x, y }: Point, entries: readonly C4LegendEntry[]): C4Legend {
  const { padding, row, swatch, gap } = C4_LEGEND;
  const text = textSize(entries.map((entry) => entry.text).join('\n')).width;
  return {
    box: {
      x,
      y,
      width: 2 * padding + swatch.width + gap + text,
      height: 2 * padding + (entries.length + 1) * row,
    },
    entries,
  };
}
