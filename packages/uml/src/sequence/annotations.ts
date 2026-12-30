import { namesOf, type NameOf } from '@gravionlabs/cartouche-drawing';
import type { AnnotationSupport } from '@gravionlabs/cartouche-format';
import {
  isFragment,
  isRef,
  type Message,
  messageIds,
  type SequenceDiagram,
  type SequenceItem,
} from './model';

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

/** What the comments of the text exports call the elements that notes and frames name. */
export const sequenceDiagramNameOf = ({
  participants,
  groups = [],
  messages,
}: SequenceDiagram): NameOf => {
  const sent: Message[] = [];
  const references: { id: string; name: string }[] = [];
  const walk = (items: readonly SequenceItem[]): void => {
    for (const item of items) {
      if (isFragment(item)) {
        walk(item.messages);
        item.else?.forEach((branch) => walk(branch.messages));
      } else if (isRef(item)) references.push({ id: item.id, name: item.ref });
      else sent.push(item);
    }
  };
  walk(messages);
  return namesOf([...participants, ...groups, ...references], sent);
};
