// What the events of the clipboard and Mod+D take from a C4 diagram and put into it.
import {
  type C4Diagram,
  copyC4Elements,
  layoutC4Diagram,
  parseC4Diagram,
  pasteC4Elements,
  serializeC4Diagram,
} from '@gravionlabs/cartouche-c4';
import { clipboardOf, countText } from '../diagram-clipboard';

const rects = (model: C4Diagram) => layoutC4Diagram(model).elements;

export const { copyText, duplicate, pasteText } = clipboardOf<C4Diagram>({
  copy: (model, ids) => copyC4Elements(model, ids, rects),
  add: (model, copy, middle) => pasteC4Elements(model, copy, rects, middle),
  idsOf: (copy) => copy.elements.map((element) => element.id),
  whatOf: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return countText(
      [count('boundary'), 'boundary', 'boundaries'],
      [count('person'), 'person', 'persons'],
      [count('system'), 'system', 'systems'],
      [count('container'), 'container', 'containers'],
    );
  },
  serialize: serializeC4Diagram,
  parse: parseC4Diagram,
  layout: rects,
});
