// Two states of a flowchart in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
import { diffFlowcharts, FLOWCHART_PARTS } from './diff';
import { FLOWCHART_PADDING, layoutFlowchart } from './layout';
import type { Flowchart } from './model';
import { holdsNodes } from './rules';
import { flowchartSize } from './size';
import { drawFlowchart, renderFlowchartSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of flowcharts. */
export function renderFlowchartDiffSvg(
  from: Flowchart,
  to: Flowchart,
  options: SvgOptions = {},
): string {
  const diff = diffFlowcharts(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderFlowchartSvg(to, options);
  }
  const { elements, links, annotations, marks } = together(
    FLOWCHART_PARTS,
    {
      layout: layoutFlowchart,
      withParts: (flowchart, nodes, lines) => ({ ...flowchart, nodes, lines }),
      padding: FLOWCHART_PADDING,
      headingOf: (node) => flowchartSize(node, true).height,
      holds: ({ type }) => holdsNodes(type),
    },
    from,
    to,
    diff.changes,
  );
  return drawFlowchart({ ...to, nodes: elements, lines: links, annotations }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
