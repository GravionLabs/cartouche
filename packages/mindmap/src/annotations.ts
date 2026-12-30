import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { MindMap } from './model';
import { allIds } from './tree';

/** The notes and frames of mind maps, which may name every topic. */
export const mindMapAnnotations = {
  list: ({ annotations = [] }) => annotations,
  replace(mindMap, annotations) {
    if (annotations.length > 0) return { ...mindMap, annotations };
    const { annotations: _, ...rest } = mindMap;
    return rest;
  },
  targets: ({ root }) => [...allIds(root)],
  linkedNotesOnly: true,
} as const satisfies AnnotationSupport<MindMap>;
