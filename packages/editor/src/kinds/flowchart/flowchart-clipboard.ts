// What the events of the clipboard and Mod+D take from a flowchart and put into it.
import {
  copyFlowchartNodes,
  type Flowchart,
  layoutFlowchart,
  parseFlowchart,
  pasteFlowchartNodes,
  serializeFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { clipboardOf, countText } from '../diagram-clipboard';

const rects = (flowchart: Flowchart) => layoutFlowchart(flowchart).elements;

export const FLOWCHART_CLIPBOARD = clipboardOf<Flowchart>({
  copy: (flowchart, ids) => copyFlowchartNodes(flowchart, ids, rects),
  add: (flowchart, copy, middle) => pasteFlowchartNodes(flowchart, copy, rects, middle),
  idsOf: (copy) => copy.nodes.map((node) => node.id),
  whatOf: ({ nodes }) => {
    const groups = nodes.filter((n) => n.type === 'group').length;
    return countText([groups, 'group', 'groups'], [nodes.length - groups, 'node', 'nodes']);
  },
  serialize: serializeFlowchart,
  parse: parseFlowchart,
  layout: rects,
});
