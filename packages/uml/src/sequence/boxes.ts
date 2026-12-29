// The groups of a sequence diagram as Mermaid and PlantUML write them: boxes around participants
// that follow each other.

import { accentColor, THEMES } from '@gravionlabs/cartouche-drawing';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import type { ParticipantGroup } from './model';

/** How much of its color the background of a box has. */
export const BOX_TINT = 0.15;

export interface GroupRun<T> {
  /** Absent for participants outside of all groups. */
  readonly group?: ParticipantGroup;
  readonly participants: readonly T[];
}

/**
 * The participants in their order, those that follow each other in one group together. A participant
 * in two groups is in the first; a group whose participants stand apart has several runs.
 */
export function groupRuns<T extends { readonly id: string }>(
  participants: Iterable<T>,
  groups: readonly ParticipantGroup[] = [],
): readonly GroupRun<T>[] {
  const runs: { group?: ParticipantGroup; participants: T[] }[] = [];
  for (const participant of participants) {
    const group = groups.find((g) => g.participants.includes(participant.id));
    const last = runs.at(-1);
    if (last && last.group === group) last.participants.push(participant);
    else runs.push({ ...(group && { group }), participants: [participant] });
  }
  return runs;
}

/** Red, green and blue of a color, each from 0 to 255. */
export function channels(color: NodeColor): readonly number[] {
  const hex = accentColor(color, THEMES.light);
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
}
