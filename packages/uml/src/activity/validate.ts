import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { activityDiagramAnnotations } from './annotations';
import type { ActivityDiagram, ActivityFlow, ActivityNode } from './model';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const ACTIVITY_FINDING_SEVERITY = {
  'unknown-node': 'error',
  'flow-into-initial': 'error',
  'flow-out-of-final': 'error',
  'unreachable-node': 'warning',
  'missing-initial-node': 'warning',
  'no-outgoing-flow': 'warning',
  'multiple-outgoing-flows': 'warning',
  'missing-guard': 'warning',
  'duplicate-guard': 'warning',
  'guard-after-fork': 'warning',
  'needless-node': 'warning',
  'duplicate-flow': 'warning',
  'unknown-lane': 'error',
  'node-outside-lanes': 'warning',
} as const satisfies Record<string, Severity>;

export type ActivityFindingCode = keyof typeof ACTIVITY_FINDING_SEVERITY;

export interface ActivityFinding extends Finding<ActivityFindingCode | AnnotationFindingCode> {
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of an activity diagram that can be read; docs/specs/activity-diagram-format.md lists
 * the rules. Flows come first, then nodes, then the diagram as a whole.
 */
export function validateActivityDiagram(diagram: ActivityDiagram): readonly ActivityFinding[] {
  const nodes = new Map(diagram.nodes.map((n) => [n.id, n]));
  const findings: ActivityFinding[] = [];
  const report = (
    code: ActivityFindingCode,
    message: string,
    path: DocumentPath,
    elementId?: string,
  ) => {
    findings.push({
      severity: ACTIVITY_FINDING_SEVERITY[code],
      code,
      message,
      path,
      ...(elementId ? { elementId } : {}),
    });
  };

  const leaving = new Map<string, ActivityFlow[]>();
  const entering = new Map<string, number>();
  for (const flow of diagram.flows) {
    const known = leaving.get(flow.from);
    if (known) known.push(flow);
    else leaving.set(flow.from, [flow]);
    entering.set(flow.to, (entering.get(flow.to) ?? 0) + 1);
  }

  /** The ends and guards of the flows seen so far. */
  const between = new Set<string>();
  /** The guards seen so far, by the decision they leave. */
  const guards = new Set<string>();
  diagram.flows.forEach((f, i) => {
    for (const end of ['from', 'to'] as const) {
      if (nodes.has(f[end])) continue;
      report(
        'unknown-node',
        `The flow "${f.id}" refers to the unknown node "${f[end]}" in "${end}"`,
        ['flows', i, end],
        f.id,
      );
    }
    if (nodes.get(f.to)?.type === 'initial') {
      report(
        'flow-into-initial',
        `The flow "${f.id}" leads into an initial node`,
        ['flows', i, 'to'],
        f.id,
      );
    }
    const source = nodes.get(f.from)?.type;
    if (source === 'final') {
      report(
        'flow-out-of-final',
        `The flow "${f.id}" leaves a final node`,
        ['flows', i, 'from'],
        f.id,
      );
    }
    if (f.guard !== undefined) {
      if (source === 'fork') {
        report(
          'guard-after-fork',
          `The flow "${f.id}" leaves a fork and has a guard`,
          ['flows', i, 'guard'],
          f.id,
        );
      } else if (source === 'decision') {
        const key = JSON.stringify([f.from, f.guard]);
        if (guards.has(key)) {
          report(
            'duplicate-guard',
            `The flow "${f.id}" has the same guard as another one out of the same decision`,
            ['flows', i, 'guard'],
            f.id,
          );
        }
        guards.add(key);
      }
    }
    const key = JSON.stringify([f.from, f.to, f.guard ?? '']);
    if (between.has(key)) {
      report(
        'duplicate-flow',
        `The flow "${f.id}" has the same nodes and guard as another one`,
        ['flows', i],
        f.id,
      );
    }
    between.add(key);
  });

  const hasInitial = diagram.nodes.some((n) => n.type === 'initial');
  const reached = reachedNodes(diagram.nodes, leaving);
  const lanes = new Set(diagram.lanes?.map(({ id }) => id));

  diagram.nodes.forEach((n, i) => {
    const label = n.name ?? n.id;
    const out = leaving.get(n.id) ?? [];
    const warn = (code: ActivityFindingCode, message: string) =>
      report(code, message, ['nodes', i], n.id);

    if (n.lane !== undefined && !lanes.has(n.lane)) {
      report(
        'unknown-lane',
        `The node "${label}" refers to the unknown lane "${n.lane}"`,
        ['nodes', i, 'lane'],
        n.id,
      );
    } else if (n.lane === undefined && lanes.size > 0) {
      warn('node-outside-lanes', `The node "${label}" lies in no lane`);
    }
    if (hasInitial && !reached.has(n.id)) {
      warn('unreachable-node', `No path from an initial node reaches the node "${label}"`);
    }
    if ((n.type === 'action' || n.type === 'decision') && out.length === 0) {
      warn('no-outgoing-flow', `No flow leaves the ${n.type} "${label}"`);
    }
    if ((n.type === 'action' || n.type === 'initial') && out.length > 1) {
      warn(
        'multiple-outgoing-flows',
        `More than one flow leaves the ${n.type} node "${label}"; a decision or a fork says which is meant`,
      );
    }
    if (n.type === 'decision' && out.filter((f) => f.guard === undefined).length > 1) {
      warn('missing-guard', `More than one flow out of the decision "${label}" has no guard`);
    }
    if (
      (n.type === 'decision' || n.type === 'fork') &&
      out.length === 1 &&
      entering.get(n.id) === 1
    ) {
      warn('needless-node', `The ${n.type} "${label}" has only one flow in and one out`);
    }
  });

  if (diagram.nodes.length > 0 && !hasInitial) {
    report('missing-initial-node', 'The diagram has no initial node', ['nodes']);
  }

  findings.push(...annotationFindings(diagram, activityDiagramAnnotations.targets(diagram)));
  return findings;
}

/** The initial nodes and those a path of flows leads to from one of them. */
function reachedNodes(
  nodes: readonly ActivityNode[],
  leaving: ReadonlyMap<string, readonly ActivityFlow[]>,
): ReadonlySet<string> {
  const reached = new Set(nodes.filter((n) => n.type === 'initial').map((n) => n.id));
  // A set is iterated including what is added during the loop.
  for (const id of reached) {
    for (const { to } of leaving.get(id) ?? []) reached.add(to);
  }
  return reached;
}
