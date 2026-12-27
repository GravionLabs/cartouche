// Two states of a state diagram in one drawing: see `../nested/compare`.

import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary } from '@gravionlabs/cartouche-drawing';
import { together } from '../nested/compare';
import { diffStateDiagrams, STATE_PARTS } from './diff';
import { layoutStateDiagram, STATE_PADDING } from './layout';
import type { StateDiagram } from './model';
import { stateSize } from './size';
import { drawStateDiagram, renderStateDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of state diagrams. */
export function renderStateDiagramDiffSvg(
  from: StateDiagram,
  to: StateDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffStateDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderStateDiagramSvg(to, options);
  }
  const { elements, links, marks } = together(
    STATE_PARTS,
    {
      layout: layoutStateDiagram,
      withParts: (diagram, states, transitions) => ({
        ...diagram,
        states,
        transitions,
      }),
      padding: STATE_PADDING,
      headingOf: (state) => stateSize(state, true).height,
    },
    from,
    to,
    diff.changes,
  );
  return drawStateDiagram({ ...to, states: elements, transitions: links }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
