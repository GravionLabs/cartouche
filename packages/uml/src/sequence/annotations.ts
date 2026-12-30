import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import { messageIds, type SequenceDiagram } from './model';

/**
 * The notes and frames of sequence diagrams, which may name participants, groups, messages and
 * references. Fragments and the own `notes` of the diagram have no id that holds, so none names them.
 */
export const sequenceDiagramAnnotations = {
  list: ({ annotations = [] }) => annotations,
  replace(diagram, annotations) {
    if (annotations.length > 0) return { ...diagram, annotations };
    const { annotations: _, ...rest } = diagram;
    return rest;
  },
  targets: ({ participants, groups = [], messages }) => [
    ...[...participants, ...groups].map(({ id }) => id),
    ...messageIds(messages),
  ],
  linkedNotesOnly: true,
} as const satisfies AnnotationSupport<SequenceDiagram>;
