// Two states of a state diagram in one drawing: see `together` of `@gravionlabs/cartouche-drawing`.

import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, together } from '@gravionlabs/cartouche-drawing';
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
  const { elements, links, annotations, marks } = together(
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
  return drawStateDiagram({ ...to, states: elements, transitions: links, annotations }, options, {
    marks,
    now: to,
    summary: changeSummary(diff),
  });
}
