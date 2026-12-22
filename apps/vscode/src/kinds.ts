// The kinds of the extension host: registered once, here (ADR 0001). Those of the webview are in
// `webview/kinds.ts`.

import { createKindRegistry, type KindRegistry } from '@gravionlabs/cartouche-format';
import { classDiagramKind, sequenceDiagramKind } from '@gravionlabs/cartouche-uml';

export const kindRegistry: KindRegistry = createKindRegistry([
  classDiagramKind,
  sequenceDiagramKind,
]);
