// What the events of the clipboard and Mod+D take from an entity-relationship diagram and put into it.
import {
  copyErElements,
  type ErDiagram,
  erDiagramViewKind,
  pasteErElements,
} from '@gravionlabs/cartouche-er';
import { clipboardOf } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ErDiagram>({
  kind: erDiagramViewKind,
  copy: copyErElements,
  add: pasteErElements,
  idsOf: (copy) => copy.entities.map((entity) => entity.id),
  counted: ({ entities }) => [[entities.length, 'entity', 'entities']],
});
