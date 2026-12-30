// What the events of the clipboard and Mod+D take from a flowchart and put into it.
import {
  copyFlowchartNodes,
  type Flowchart,
  flowchartViewKind,
  layoutFlowchart,
  pasteFlowchartNodes,
} from '@gravionlabs/cartouche-flowchart';
import { clipboardOf } from '../diagram-clipboard';

const rects = (flowchart: Flowchart) => layoutFlowchart(flowchart).elements;

export const FLOWCHART_CLIPBOARD = clipboardOf<Flowchart>({
  kind: flowchartViewKind,
  copy: (flowchart, ids) => copyFlowchartNodes(flowchart, ids, rects),
  add: (flowchart, copy, middle) => pasteFlowchartNodes(flowchart, copy, rects, middle),
  idsOf: (copy) => copy.nodes.map((node) => node.id),
  counted: ({ nodes }) => {
    const groups = nodes.filter((n) => n.type === 'group').length;
    return [
      [groups, 'group', 'groups'],
      [nodes.length - groups, 'node', 'nodes'],
    ];
  },
});
