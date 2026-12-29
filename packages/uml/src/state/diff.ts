// What differs between two state diagrams: states and transitions are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { State, StateDiagram, Transition } from './model';

export const STATE_PARTS: NestedParts<StateDiagram, State, Transition> = {
  element: () => 'state',
  link: 'transition',
  elements: ({ states }) => states,
  links: ({ transitions }) => transitions,
  diagramFields: ({ name, description, direction, spacing }) => ({
    name,
    description,
    direction,
    spacing,
  }),
  elementFields: ({ type, name, description, color, parent, entry, do: during, exit }) => ({
    type,
    name,
    description,
    color,
    parent,
    entry,
    do: during,
    exit,
  }),
  linkFields: ({ from, to, trigger, guard, action }) => ({
    from,
    to,
    trigger,
    guard,
    action,
  }),
};

/** The {@link DiagramKind.diff} of state diagrams. */
export const diffStateDiagrams = (
  from: StateDiagram,
  to: StateDiagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(STATE_PARTS, from, to, options);
