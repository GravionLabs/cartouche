// The samples of `samples/`, which the new dialog of the editor lists too: every file of the folder.

import { readdirSync, readFileSync } from 'node:fs';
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
  sequenceDiagramKind,
  stateDiagramKind,
  useCaseDiagramKind,
} from './kinds';

export interface Sample {
  /** The name of the file without `.uml.yaml`, `.er.yaml`, `.c4.yaml`, `.mindmap.yaml` or `.flow.yaml`. */
  readonly id: string;
  /** The name of the file. */
  readonly file: string;
  /** The id of its kind. */
  readonly kind: string;
  readonly title: string;
  readonly description: string;
  readonly text: string;
}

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

/** The ending of a diagram file in YAML. */
export const DIAGRAM_FILE = /\.(uml|er|c4|mindmap|flow)\.yaml$/;

export function readSamples(repoRoot: string): readonly Sample[] {
  const folder = resolve(repoRoot, 'samples');
  return readdirSync(folder)
    .filter((file) => DIAGRAM_FILE.test(file))
    .sort()
    .map((file) => {
      const text = readFileSync(resolve(folder, file), 'utf8');
      const kind = KINDS.find(({ id }) => text.startsWith(`kind: ${id}\n`));
      if (!kind) throw new Error(`samples/${file} is of no known kind.`);
      const { name, description = '' } = kind.parse(text).model;
      return {
        id: file.replace(DIAGRAM_FILE, ''),
        file,
        kind: kind.id,
        title: name,
        description,
        text,
      };
    });
}

/** The kinds in the order of the page, with the heading of each. */
export const SAMPLE_GROUPS = [
  { kind: classDiagramKind.id, heading: 'Class diagrams' },
  { kind: sequenceDiagramKind.id, heading: 'Sequence diagrams' },
  { kind: stateDiagramKind.id, heading: 'State diagrams' },
  { kind: activityDiagramKind.id, heading: 'Activity diagrams' },
  { kind: componentDiagramKind.id, heading: 'Component diagrams' },
  { kind: useCaseDiagramKind.id, heading: 'Use case diagrams' },
  { kind: deploymentDiagramKind.id, heading: 'Deployment diagrams' },
  { kind: erDiagramKind.id, heading: 'Entity-relationship diagrams' },
  { kind: c4DiagramKind.id, heading: 'C4 diagrams' },
  { kind: mindMapKind.id, heading: 'Mind maps' },
  { kind: flowchartKind.id, heading: 'Flowcharts' },
] as const;
