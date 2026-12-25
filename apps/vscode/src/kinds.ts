// The kinds of the extension host: registered once, here (ADR 0001). Those of the webview are in
// `webview/kinds.ts`.

import { erDiagramKind } from '@gravionlabs/cartouche-er';
import { createKindRegistry, type KindRegistry } from '@gravionlabs/cartouche-format';
import {
  activityDiagramKind,
  classDiagramKind,
  componentDiagramKind,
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
]);

/**
 * The ending of a diagram file of the extension that the name has, as `.uml.yaml`; JSON files are
 * left to the text editor. `package.json` names the same endings.
 */
export function yamlEnding(name: string): string | undefined {
  return kindRegistry
    .all()
    .flatMap(({ filePatterns }) => filePatterns.map((pattern) => pattern.replace(/^\*/, '')))
    .find((ending) => ending.endsWith('.yaml') && name.toLowerCase().endsWith(ending));
}
