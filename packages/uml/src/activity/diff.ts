// What differs between two activity diagrams. Lanes, nodes and flows are matched by their id. The
// order of the lanes is part of the diagram; that of nodes and flows is not. Notes
// and frames follow them.

import type { DiagramDiff, DiffOptions, ElementChange } from '@gravionlabs/cartouche-format';
import {
  changed,
  diffAnnotations,
  fieldChanges,
  type Fields,
  pair,
  type Pairs,
  reordered,
} from '@gravionlabs/cartouche-drawing';
import type { ActivityDiagram, ActivityFlow, ActivityLane, ActivityNode } from './model';

/** The {@link DiagramKind.diff} of activity diagrams. */
export function diffActivityDiagrams(
  from: ActivityDiagram,
  to: ActivityDiagram,
  { positions = false }: DiffOptions = {},
): DiagramDiff {
  let positionsChanged = 0;
  /** The position, when it differs and is to be listed. */
  const moved = (before: ActivityNode, after: ActivityNode) => {
    const fields = fieldChanges({ position: before.position }, { position: after.position });
    if (fields.length > 0) positionsChanged++;
    return positions ? fields : [];
  };
  const nodeName = ({ id, name }: ActivityNode) => name ?? id;
  const nodeNames = new Map([...from.nodes, ...to.nodes].map((n) => [n.id, nodeName(n)]));
  const flowName = ({ from, to }: ActivityFlow) =>
    `${nodeNames.get(from) ?? from} → ${nodeNames.get(to) ?? to}`;
  const byId = <T extends { readonly id: string }>(before: readonly T[], after: readonly T[]) =>
    pair(before, after, ({ id }) => id);

  const changes: ElementChange[] = changed(
    'diagram',
    to.name,
    undefined,
    fieldChanges(diagramFields(from), diagramFields(to)),
  );

  const list = <T extends { readonly id: string }>(
    element: string,
    { removed, added, kept }: Pairs<T>,
    name: (value: T) => string,
    fields: (old: T, now: T, index: number) => ElementChange['fields'],
  ) => {
    for (const value of removed) {
      changes.push({ change: 'removed', element, name: name(value), id: value.id });
    }
    for (const value of added) {
      changes.push({ change: 'added', element, name: name(value), id: value.id });
    }
    kept.forEach(([old, now], index) => {
      changes.push(...changed(element, name(now), now.id, fields(old, now, index)!));
    });
  };

  const [oldLanes, newLanes] = [from.lanes ?? [], to.lanes ?? []];
  const lanes = byId(oldLanes, newLanes);
  const order = reordered(
    lanes.kept.map(([old, now]) => [oldLanes.indexOf(old), newLanes.indexOf(now)]),
    lanes.kept.map(([, now]) => now.name),
  );
  list(
    'lane',
    lanes,
    (lane: ActivityLane) => lane.name,
    (old, now, index) => [
      ...fieldChanges({ name: old.name }, { name: now.name }),
      ...(order.get(index) ?? []),
    ],
  );
  list('node', byId(from.nodes, to.nodes), nodeName, (old, now) => [
    ...fieldChanges(nodeFields(old), nodeFields(now)),
    ...moved(old, now),
  ]);
  list('flow', byId(from.flows, to.flows), flowName, (old, now) =>
    fieldChanges(flowFields(old), flowFields(now)),
  );

  const annotations = diffAnnotations(from.annotations ?? [], to.annotations ?? [], { positions });
  return {
    changes: [...changes, ...annotations.changes],
    positionsChanged: positionsChanged + annotations.positionsChanged,
  };
}

const diagramFields = ({ name, description, direction, spacing }: ActivityDiagram): Fields => ({
  name,
  description,
  direction,
  spacing,
});

const nodeFields = ({ type, name, description, color, lane }: ActivityNode): Fields => ({
  type,
  name,
  description,
  color,
  lane,
});

const flowFields = ({ from, to, guard }: ActivityFlow): Fields => ({ from, to, guard });
