// Two states of an activity diagram in one drawing. What was removed is put back into the new
// diagram: a lane after the one it followed, a node at its old position unless another node stands
// there; then both are laid out together.

import { annotationIds, type Rect, type SvgOptions } from '@gravionlabs/cartouche-format';
import {
  changeSummary,
  type Mark,
  merge,
  mergeAnnotations,
  pair,
  withoutCovering,
} from '@gravionlabs/cartouche-drawing';
import { diffActivityDiagrams } from './diff';
import { layoutActivityDiagram } from './layout';
import type { ActivityDiagram, ActivityFlow, ActivityLane, ActivityNode } from './model';
import { drawActivityDiagram, renderActivityDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of activity diagrams. */
export function renderActivityDiagramDiffSvg(
  from: ActivityDiagram,
  to: ActivityDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffActivityDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderActivityDiagramSvg(to, options);
  }
  const { diagram, marks } = together(from, to, diff.changes);
  return drawActivityDiagram(diagram, options, { marks, now: to, summary: changeSummary(diff) });
}

/** The new diagram with what was removed, and the mark of everything in it that has one. */
function together(
  from: ActivityDiagram,
  to: ActivityDiagram,
  changes: ReturnType<typeof diffActivityDiagrams>['changes'],
): { diagram: ActivityDiagram; marks: ReadonlyMap<object, Mark> } {
  const marks = new Map<object, Mark>();
  const byId = <T extends { readonly id: string }>(old: readonly T[], now: readonly T[]) =>
    pair(old, now, ({ id }) => id);
  const [oldLanes, newLanes] = [from.lanes ?? [], to.lanes ?? []];
  const lanes = byId(oldLanes, newLanes);
  const nodes = byId(from.nodes, to.nodes);
  const flows = byId(from.flows, to.flows);

  // An id of something removed may name something else in the new diagram, also where that refers
  // to nothing or is a note or frame: what is put back must not give it a meaning.
  const taken = new Set([
    ...[...newLanes, ...to.nodes, ...to.flows].map(({ id }) => id),
    ...to.nodes.flatMap(({ lane }) => lane ?? []),
    ...to.flows.flatMap((f) => [f.from, f.to]),
    ...annotationIds(to),
  ]);
  const free = (id: string) => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };
  const newIds = new Map<string, string>();
  for (const { id } of [...lanes.removed, ...nodes.removed, ...flows.removed]) {
    newIds.set(id, free(id));
  }
  const at = (id: string) => newIds.get(id) ?? id;

  /** The list of the new diagram with the removed ones, each marked. */
  const list = <T extends { readonly id: string }>(
    element: string,
    old: readonly T[],
    now: readonly T[],
    { removed, added, kept }: ReturnType<typeof byId<T>>,
    back: (value: T) => T,
  ): T[] => {
    const changed = new Set(
      changes.filter((c) => c.change === 'changed' && c.element === element).map(({ id }) => id),
    );
    const stays = new Map(
      now.map((value) => {
        const next = { ...value };
        const mark = added.includes(value)
          ? 'added'
          : changed.has(value.id)
            ? 'changed'
            : undefined;
        if (mark) marks.set(next, mark);
        return [value, next] as const;
      }),
    );
    const is = new Map(kept);
    return merge(
      [...stays.values()],
      old,
      (value) => stays.get(is.get(value)!),
      (value) => {
        if (!removed.includes(value)) return undefined;
        const ghost = back(value);
        marks.set(ghost, 'removed');
        return ghost;
      },
    );
  };

  const oldLaneIds = new Set(oldLanes.map(({ id }) => id));
  const oldNodeIds = new Set(from.nodes.map(({ id }) => id));
  const allLanes = list<ActivityLane>('lane', oldLanes, newLanes, lanes, (lane) => ({
    ...lane,
    id: at(lane.id),
  }));
  const diagram: ActivityDiagram = {
    ...to,
    ...(allLanes.length > 0 && { lanes: allLanes }),
    nodes: list<ActivityNode>('node', from.nodes, to.nodes, nodes, ({ lane, ...node }) => ({
      ...node,
      id: at(node.id),
      // A lane that the old diagram did not have was no lane there.
      ...(lane !== undefined && oldLaneIds.has(lane) && { lane: at(lane) }),
    })),
    // A removed flow that named no node was not drawn, and is not now.
    flows: list<ActivityFlow>(
      'flow',
      from.flows,
      to.flows,
      {
        ...flows,
        removed: flows.removed.filter((f) => oldNodeIds.has(f.from) && oldNodeIds.has(f.to)),
      },
      (flow) => ({ ...flow, id: at(flow.id), from: at(flow.from), to: at(flow.to) }),
    ),
  };
  const clear = withoutCovered(diagram, marks);

  const oldIds = new Set([...oldLanes, ...from.nodes, ...from.flows].map(({ id }) => id));
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) => (oldIds.has(id) ? at(id) : undefined),
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  if (merged.annotations.length === 0) return { diagram: clear, marks };
  const both = { ...clear, annotations: merged.annotations };
  const annotations = withoutCovering(
    merged.annotations,
    marks,
    () => coverable(from),
    () => coverable(both, (node) => marks.get(node) !== 'removed'),
  );
  return { diagram: { ...both, annotations }, marks };
}

/** What a removed note must not cover: the nodes. */
function coverable(diagram: ActivityDiagram, stays: (node: ActivityNode) => boolean = () => true) {
  const { elements, annotations: places } = layoutActivityDiagram(diagram);
  const cards = new Map(
    diagram.nodes.filter(stays).map(({ id }) => [id, elements.get(id)!] as const),
  );
  return { cards, places };
}

/**
 * A removed node cannot stand where it was when a node of the new diagram stands there now: it gives
 * up its position, and the layout finds it a place. It is asked of the layout of both states, as
 * the lanes move their nodes.
 */
function withoutCovered(diagram: ActivityDiagram, marks: Map<object, Mark>): ActivityDiagram {
  const { elements } = layoutActivityDiagram(diagram);
  const here = diagram.nodes
    .filter((node) => marks.get(node) !== 'removed')
    .map(({ id }) => elements.get(id)!);
  const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  return {
    ...diagram,
    nodes: diagram.nodes.map((node) => {
      if (marks.get(node) !== 'removed' || !node.position) return node;
      if (!here.some((rect) => overlaps(elements.get(node.id)!, rect))) return node;
      const { position: _, ...free } = node;
      marks.set(free, 'removed');
      return free;
    }),
  };
}
