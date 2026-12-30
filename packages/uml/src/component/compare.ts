// Two states of a component diagram in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import { annotationIds, type SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
import { COMPONENT_PARTS, diffComponentDiagrams } from './diff';
import { COMPONENT_PADDING, layoutComponentDiagram } from './layout';
import type { ComponentDiagram } from './model';
import { componentSize } from './size';
import { drawComponentDiagram, renderComponentDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of component diagrams. */
export function renderComponentDiagramDiffSvg(
  from: ComponentDiagram,
  to: ComponentDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffComponentDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderComponentDiagramSvg(to, options);
  }
  const { elements, links, marks } = together(
    COMPONENT_PARTS,
    {
      layout: layoutComponentDiagram,
      withParts: (diagram, elements, relations) => ({ ...diagram, elements, relations }),
      taken: annotationIds(to),
      padding: COMPONENT_PADDING,
      headingOf: (element) => componentSize(element, true).height,
      holds: ({ type }) => type !== 'interface',
    },
    from,
    to,
    diff.changes,
  );
  return drawComponentDiagram({ ...to, elements, relations: links }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
