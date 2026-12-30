// What the events of the clipboard and Mod+D take from a class diagram and put into it.
import {
  type ClassDiagram,
  classDiagramViewKind,
  copyClassElements,
  pasteClassElements,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ClassDiagram>({
  kind: classDiagramViewKind,
  copy: copyClassElements,
  add: pasteClassElements,
  idsOf: (copy) => [...copy.packages, ...copy.classes].map((element) => element.id),
  // E.g. `1 class and 2 packages`.
  counted: ({ classes, packages }) => [
    [classes.length, 'class', 'classes'],
    [packages.length, 'package', 'packages'],
  ],
});
