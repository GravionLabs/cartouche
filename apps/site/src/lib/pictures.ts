// The pictures of the site: the examples of `docs/examples`, drawn by the SVG renderers.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXAMPLES } from './kinds';

export const THEMES = ['light', 'dark'] as const;

/** The SVG of each example in light and dark, by its path below `docs/images`. */
export function drawPictures(repoRoot: string): ReadonlyMap<string, string> {
  return new Map(
    EXAMPLES.flatMap(({ file, kind }) => {
      const text = readFileSync(resolve(repoRoot, 'docs/examples', file), 'utf8');
      const name = file.replace('.uml.yaml', '');
      return THEMES.map((theme): [string, string] => {
        // Each kind gets the model that its own parser made.
        const { model } = kind.parse(text);
        const svg = kind.svg(model as never, { theme, idPrefix: `${name}-${theme}-` });
        return [`examples/${name}-${theme}.svg`, svg];
      });
    }),
  );
}
