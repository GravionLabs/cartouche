// The kinds of the extension host: registered once, here (ADR 0001). Those of the webview are in
// `webview/kinds.ts`.

import { c4DiagramKind } from '@gravionlabs/cartouche-c4';
import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { flowchartKind } from '@gravionlabs/cartouche-flowchart';
import { createKindRegistry, type KindRegistry } from '@gravionlabs/cartouche-format';
import { mindMapKind } from '@gravionlabs/cartouche-mindmap';
import {
  activityDiagramKind,
  classDiagramKind,
  componentDiagramKind,
  deploymentDiagramKind,
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';

export const kindRegistry: KindRegistry = createKindRegistry([
  classDiagramKind,
  sequenceDiagramKind,
  erDiagramKind,
  stateDiagramKind,
  activityDiagramKind,
  componentDiagramKind,
  useCaseDiagramKind,
  deploymentDiagramKind,
  c4DiagramKind,
  mindMapKind,
  flowchartKind,
]);

/** The languages of the fences of Markdown that hold a diagram; here, as one is the id of a kind. */
export const FENCES: readonly string[] = ['uml', 'er', 'c4', 'mindmap', 'flow'];

/**
 * The diagram files a fence language names, `*.<language>.yaml`: a saved one shows in the Markdown
 * preview. A kind that is added to `FENCES` is watched with it.
 */
export const DIAGRAM_FILE_GLOB = `**/*.{${FENCES.join(',')}}.yaml`;

/**
 * The ending of a diagram file that the name has, as `.uml.yaml` or `.er.json`: the files that are
 * checked for Problems. `package.json` names the same endings.
 */
export function diagramEnding(name: string): string | undefined {
  return kindRegistry
    .all()
    .flatMap(({ filePatterns }) => filePatterns.map((pattern) => pattern.replace(/^\*/, '')))
    .find((ending) => name.toLowerCase().endsWith(ending));
}

/**
 * The same for the YAML form only, which the extension opens as a diagram; JSON files are left to
 * the text editor.
 */
export function yamlEnding(name: string): string | undefined {
  const ending = diagramEnding(name);
  return ending?.endsWith('.yaml') ? ending : undefined;
}
