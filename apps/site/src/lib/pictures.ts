// The pictures of the site: the examples of `docs/examples`, drawn by the SVG renderers.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classDiagramKind, EXAMPLES, sequenceDiagramKind } from './kinds';
import { readSamples } from './samples';

export const THEMES = ['light', 'dark'] as const;

type Kind = typeof classDiagramKind | typeof sequenceDiagramKind;

function draw(path: string, kind: Kind, text: string): [string, string][] {
  const name = path.slice(path.indexOf('/') + 1);
  return THEMES.map((theme): [string, string] => {
    // Each kind gets the model that its own parser made.
    const { model } = kind.parse(text);
    const svg = kind.svg(model as never, { theme, idPrefix: `${name}-${theme}-` });
    return [`${path}-${theme}.svg`, svg];
  });
}

/** The SVG of each example in light and dark, by its path below `docs/images`. */
export function drawPictures(repoRoot: string): ReadonlyMap<string, string> {
  return new Map(
    EXAMPLES.flatMap(({ file, kind }) => {
      const text = readFileSync(resolve(repoRoot, 'docs/examples', file), 'utf8');
      return draw(`examples/${file.replace('.uml.yaml', '')}`, kind, text);
    }),
  );
}

/** The SVG of each sample in light and dark; they are only on the site, not stored in `docs`. */
export function drawSamples(repoRoot: string): ReadonlyMap<string, string> {
  return new Map(
    readSamples(repoRoot).flatMap(({ id, kind, text }) =>
      draw(
        `samples/${id}`,
        kind === classDiagramKind.id ? classDiagramKind : sequenceDiagramKind,
        text,
      ),
    ),
  );
}
