// Two states of a use case diagram in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import { annotationIds, type SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
import { diffUseCaseDiagrams, USE_CASE_PARTS } from './diff';
import { layoutUseCaseDiagram, SYSTEM_PADDING } from './layout';
import type { UseCaseDiagram } from './model';
import { useCaseSize } from './size';
import { drawUseCaseDiagram, renderUseCaseDiagramSvg } from './svg';
import { inSystems } from './systems';

/** The {@link DiagramKind.diffSvg} of use case diagrams. */
export function renderUseCaseDiagramDiffSvg(
  from: UseCaseDiagram,
  to: UseCaseDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffUseCaseDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderUseCaseDiagramSvg(to, options);
  }
  // Only with the parents that the format means is what lies in a system known.
  const meant = (diagram: UseCaseDiagram) => ({
    ...diagram,
    elements: inSystems(diagram.elements),
  });
  const { elements, links, marks } = together(
    USE_CASE_PARTS,
    {
      layout: layoutUseCaseDiagram,
      withParts: (diagram, elements, relations) => ({ ...diagram, elements, relations }),
      taken: annotationIds(to),
      padding: SYSTEM_PADDING,
      headingOf: (element) => useCaseSize(element, true).height,
      holds: ({ type }) => type === 'system',
    },
    meant(from),
    meant(to),
    diff.changes,
  );
  return drawUseCaseDiagram({ ...to, elements, relations: links }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
