// The pictures of the site: the examples of `docs/examples`, drawn by the SVG renderers.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  activityDiagramKind,
  c4DiagramKind,
  classDiagramKind,
  componentDiagramKind,
  deploymentDiagramKind,
  erDiagramKind,
  flowchartKind,
  mindMapKind,
  EXAMPLES,
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
} from './kinds';
import { DIAGRAM_FILE, readSamples } from './samples';

export const THEMES = ['light', 'dark'] as const;

const KINDS = [
  classDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramKind,
  erDiagramKind,
  c4DiagramKind,
  mindMapKind,
  flowchartKind,
];

type Kind = (typeof KINDS)[number];

function draw(path: string, kind: Kind, text: string): [string, string][] {
  return THEMES.map((theme): [string, string] => {
    // Each kind gets the model that its own parser made.
    const { model } = kind.parse(text);
    // No `idPrefix`: each picture is a file of its own, the one that `cartouche export` writes.
    const svg = kind.svg(model as never, { theme });
    return [`${path}-${theme}.svg`, svg];
  });
}

/** The SVG of each example in light and dark, by its path below `docs/images`. */
export function drawPictures(repoRoot: string): ReadonlyMap<string, string> {
  return new Map(
    EXAMPLES.flatMap(({ file, kind }) => {
      const text = readFileSync(resolve(repoRoot, 'docs/examples', file), 'utf8');
      return draw(`examples/${file.replace(DIAGRAM_FILE, '')}`, kind, text);
    }),
  );
}

/** The SVG of each sample in light and dark; they are only on the site, not stored in `docs`. */
export function drawSamples(repoRoot: string): ReadonlyMap<string, string> {
  return new Map(
    readSamples(repoRoot).flatMap(({ id, kind, text }) =>
      // `readSamples` takes only samples of a known kind.
      draw(
        `samples/${id}`,
        KINDS.find((known) => known.id === kind)!,
        text,
      ),
    ),
  );
}
