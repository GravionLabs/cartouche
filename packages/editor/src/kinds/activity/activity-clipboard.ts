// What the events of the clipboard and Mod+D take from an activity diagram and put into it.
import {
  type ActivityDiagram,
  activityDiagramKind,
  copyActivityElements,
  pasteActivityElements,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ActivityDiagram>({
  kind: activityDiagramKind,
  copy: copyActivityElements,
  add: pasteActivityElements,
  idsOf: (copy) => copy.nodes.map((node) => node.id),
  counted: ({ nodes }) => [[nodes.length, 'node', 'nodes']],
});
