// What the events of the clipboard and Mod+D take from an activity diagram and put into it.
import {
  type ActivityDiagram,
  copyActivityElements,
  layoutActivityDiagram,
  parseActivityDiagram,
  pasteActivityElements,
  serializeActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ActivityDiagram>({
  copy: copyActivityElements,
  add: pasteActivityElements,
  idsOf: (copy) => copy.nodes.map((node) => node.id),
  whatOf: ({ nodes }) => countText([nodes.length, 'node', 'nodes']),
  serialize: serializeActivityDiagram,
  parse: parseActivityDiagram,
  layout: (model) => layoutActivityDiagram(model).elements,
});
