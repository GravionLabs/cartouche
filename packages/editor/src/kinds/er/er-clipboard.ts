// What the events of the clipboard and Mod+D take from an entity-relationship diagram and put into it.
import {
  copyErElements,
  type ErDiagram,
  layoutErDiagram,
  parseErDiagram,
  pasteErElements,
  serializeErDiagram,
} from '@gravionlabs/cartouche-er';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ErDiagram>({
  copy: copyErElements,
  add: pasteErElements,
  idsOf: (copy) => copy.entities.map((entity) => entity.id),
  whatOf: ({ entities }) => countText([entities.length, 'entity', 'entities']),
  serialize: serializeErDiagram,
  parse: parseErDiagram,
  layout: (model) => layoutErDiagram(model).elements,
});
