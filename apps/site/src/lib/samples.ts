// The samples of `samples/`, which the new dialog of the editor lists too: every file of the folder.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classDiagramKind, sequenceDiagramKind } from './kinds';

export interface Sample {
  /** The name of the file without `.uml.yaml`. */
  readonly id: string;
  /** The id of its kind. */
  readonly kind: string;
  readonly title: string;
  readonly description: string;
  readonly text: string;
}

const KINDS = [classDiagramKind, sequenceDiagramKind];

export function readSamples(repoRoot: string): readonly Sample[] {
  const folder = resolve(repoRoot, 'samples');
  return readdirSync(folder)
    .filter((file) => file.endsWith('.uml.yaml'))
    .sort()
    .map((file) => {
      const text = readFileSync(resolve(folder, file), 'utf8');
      const kind = KINDS.find(({ id }) => text.startsWith(`kind: ${id}\n`));
      if (!kind) throw new Error(`samples/${file} is of no known kind.`);
      const { name, description = '' } = kind.parse(text).model;
      return { id: file.replace('.uml.yaml', ''), kind: kind.id, title: name, description, text };
    });
}

/** The kinds in the order of the page, with the heading of each. */
export const SAMPLE_GROUPS = [
  { kind: classDiagramKind.id, heading: 'Class diagrams' },
  { kind: sequenceDiagramKind.id, heading: 'Sequence diagrams' },
] as const;
