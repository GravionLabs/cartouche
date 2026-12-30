// Two states of a C4 diagram in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { C4_PARTS, diffC4Diagrams } from './diff';
import { C4_PADDING, layoutC4Diagram } from './layout';
import type { C4Diagram } from './model';
import { holdsElements } from './rules';
import { c4Size } from './size';
import { drawC4Diagram, renderC4DiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of C4 diagrams. */
export function renderC4DiagramDiffSvg(
  from: C4Diagram,
  to: C4Diagram,
  options: SvgOptions = {},
): string {
  const diff = diffC4Diagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderC4DiagramSvg(to, options);
  }
  const { elements, links, annotations, marks } = together(
    C4_PARTS,
    {
      layout: layoutC4Diagram,
      withParts: (diagram, elements, relations) => ({ ...diagram, elements, relations }),
      padding: C4_PADDING,
      headingOf: (element) => c4Size(element, true).height,
      holds: ({ type }) => holdsElements(type),
    },
    from,
    to,
    diff.changes,
  );
  return drawC4Diagram({ ...to, elements, relations: links, annotations }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
