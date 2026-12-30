// What the events of the clipboard and Mod+D take from a data flow diagram and put into it.
import {
  copyDataFlowElements,
  type DataFlowDiagram,
  dataFlowDiagramKind,
  layoutDataFlowDiagram,
  pasteDataFlowElements,
} from '@gravionlabs/cartouche-dfd';
import { clipboardOf } from '../diagram-clipboard';

const rects = (model: DataFlowDiagram) => layoutDataFlowDiagram(model).elements;

export const DFD_CLIPBOARD = clipboardOf<DataFlowDiagram>({
  kind: dataFlowDiagramKind,
  copy: (model, ids) => copyDataFlowElements(model, ids, rects),
  add: (model, copy, middle) => pasteDataFlowElements(model, copy, rects, middle),
  idsOf: (copy) => copy.elements.map((element) => element.id),
  counted: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return [
      [count('boundary'), 'trust boundary', 'trust boundaries'],
      [count('external'), 'external entity', 'external entities'],
      [count('process'), 'process', 'processes'],
      [count('store'), 'data store', 'data stores'],
    ];
  },
});
