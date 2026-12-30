// What the events of the clipboard and Mod+D take from a data flow diagram and put into it.
import {
  copyDataFlowElements,
  type DataFlowDiagram,
  layoutDataFlowDiagram,
  parseDataFlowDiagram,
  pasteDataFlowElements,
  serializeDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import { clipboardOf, countText } from '../diagram-clipboard';

const rects = (model: DataFlowDiagram) => layoutDataFlowDiagram(model).elements;

export const DFD_CLIPBOARD = clipboardOf<DataFlowDiagram>({
  copy: (model, ids) => copyDataFlowElements(model, ids, rects),
  add: (model, copy, middle) => pasteDataFlowElements(model, copy, rects, middle),
  idsOf: (copy) => copy.elements.map((element) => element.id),
  whatOf: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return countText(
      [count('boundary'), 'trust boundary', 'trust boundaries'],
      [count('external'), 'external entity', 'external entities'],
      [count('process'), 'process', 'processes'],
      [count('store'), 'data store', 'data stores'],
    );
  },
  serialize: serializeDataFlowDiagram,
  parse: parseDataFlowDiagram,
  layout: rects,
});
