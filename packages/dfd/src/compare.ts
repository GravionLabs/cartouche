// Two states of a data flow diagram in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { crossingsOf } from './crossings';
import { DATA_FLOW_PARTS, diffDataFlowDiagrams } from './diff';
import { DATA_FLOW_PADDING, layoutDataFlowDiagram } from './layout';
import type { DataFlowDiagram } from './model';
import { inBoundaries } from './nesting';
import { holdsElements } from './rules';
import { dataFlowSize } from './size';
import { drawDataFlowDiagram, renderDataFlowDiagramSvg } from './svg';

/** The diagram as it is shown, so that nothing lies in what is no boundary. */
const shown = (diagram: DataFlowDiagram): DataFlowDiagram => ({
  ...diagram,
  elements: inBoundaries(diagram.elements),
});

/** The {@link DiagramKind.diffSvg} of data flow diagrams. */
export function renderDataFlowDiagramDiffSvg(
  from: DataFlowDiagram,
  to: DataFlowDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffDataFlowDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderDataFlowDiagramSvg(to, options);
  }
  const { elements, links, annotations, marks } = together(
    DATA_FLOW_PARTS,
    {
      layout: layoutDataFlowDiagram,
      withParts: (diagram, elements, flows) => ({ ...diagram, elements, flows }),
      padding: DATA_FLOW_PADDING,
      headingOf: (element) => dataFlowSize(element, true).height,
      holds: ({ type }) => holdsElements(type),
    },
    shown(from),
    shown(to),
    diff.changes,
  );
  const combined = { ...to, elements, flows: links, annotations };

  // A removed flow crosses what it crossed before, wherever its ends stand now.
  const crossings = new Map(crossingsOf(combined));
  const before = crossingsOf(from);
  const removed = new Set(
    diff.changes.flatMap((c) => (c.change === 'removed' && c.element === 'flow' ? c.id! : [])),
  );
  for (const flow of links) {
    if (marks.get(flow) !== 'removed') continue;
    // Its id has a `~` appended for each time the new diagram uses it.
    let id = flow.id;
    while (!removed.has(id)) id = id.slice(0, -1);
    const crossed = before.get(id);
    if (crossed) crossings.set(flow.id, crossed);
    else crossings.delete(flow.id);
  }

  return drawDataFlowDiagram(combined, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
    crossings,
  });
}
