import type { DiagramKind } from '@gravionlabs/cartouche-format';
import type { FlowchartLayout } from './layout';
import { flowchartMermaidImporter } from './mermaid-read';
import type { Flowchart } from './model';
import { flowchartViewKind } from './view-kind';

/** Flowcharts, as a kind of diagram. */
export const flowchartKind: DiagramKind<Flowchart, FlowchartLayout> = {
  ...flowchartViewKind,
  importers: [flowchartMermaidImporter],
};
