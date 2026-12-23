// What the events of the clipboard and Mod+D take from a state diagram and put into it.
import {
  copyStateElements,
  layoutStateDiagram,
  parseStateDiagram,
  pasteStateElements,
  serializeStateDiagram,
  type StateDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<StateDiagram>({
  copy: copyStateElements,
  add: pasteStateElements,
  idsOf: (copy) => copy.states.map((state) => state.id),
  whatOf: ({ states }) => countText([states.length, 'state', 'states']),
  serialize: serializeStateDiagram,
  parse: parseStateDiagram,
  layout: (model) => layoutStateDiagram(model).elements,
});
