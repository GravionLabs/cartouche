// What the events of the clipboard and Mod+D take from a C4 diagram and put into it.
import {
  type C4Diagram,
  c4DiagramKind,
  copyC4Elements,
  layoutC4Diagram,
  pasteC4Elements,
} from '@gravionlabs/cartouche-c4';
import { clipboardOf } from '../diagram-clipboard';

const rects = (model: C4Diagram) => layoutC4Diagram(model).elements;

export const { copyText, duplicate, pasteText } = clipboardOf<C4Diagram>({
  kind: c4DiagramKind,
  copy: (model, ids) => copyC4Elements(model, ids, rects),
  add: (model, copy, middle) => pasteC4Elements(model, copy, rects, middle),
  idsOf: (copy) => copy.elements.map((element) => element.id),
  counted: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return [
      [count('boundary'), 'boundary', 'boundaries'],
      [count('person'), 'person', 'persons'],
      [count('system'), 'system', 'systems'],
      [count('container'), 'container', 'containers'],
    ];
  },
});
