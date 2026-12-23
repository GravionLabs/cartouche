// What the events of the clipboard and Mod+D take from a class diagram and put into it.
import {
  type ClassDiagram,
  copyClassElements,
  layoutClassDiagram,
  parseClassDiagram,
  pasteClassElements,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ClassDiagram>({
  copy: copyClassElements,
  add: pasteClassElements,
  idsOf: (copy) => [...copy.packages, ...copy.classes].map((element) => element.id),
  // E.g. `1 class and 2 packages`.
  whatOf: ({ classes, packages }) =>
    countText([classes.length, 'class', 'classes'], [packages.length, 'package', 'packages']),
  serialize: serializeClassDiagram,
  parse: parseClassDiagram,
  layout: (model) => layoutClassDiagram(model).elements,
});
