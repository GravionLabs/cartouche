import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';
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

/** What the comments of the text exports call the elements that notes and frames name. */
export const mindMapNameOf = ({ root }: MindMap): NameOf => {
  const topics: { id: string; name: string }[] = [];
  const walk = ({ id, text, children }: MindMapNode): void => {
    topics.push({ id, name: text });
    children.forEach(walk);
  };
  walk(root);
  return namesOf(topics);
};
