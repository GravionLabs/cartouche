import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { stateDiagramAnnotations } from './annotations';
import type { State, StateDiagram } from './model';
import { pseudostateOf } from './pseudostates';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const STATE_FINDING_SEVERITY = {
  'unknown-state': 'error',
  'unknown-parent': 'error',
  'parent-cycle': 'error',
  'pseudostate-parent': 'error',
  'transition-into-initial': 'error',
  'transition-out-of-final': 'error',
  'duplicate-initial-state': 'error',
  'unreachable-state': 'warning',
  'missing-initial-state': 'warning',
  'duplicate-state-name': 'warning',
  'duplicate-transition': 'warning',
  'unguarded-choice': 'warning',
  'incomplete-choice': 'warning',
  'unbalanced-fork': 'warning',
  'unbalanced-join': 'warning',
  'history-outside-state': 'error',
  'duplicate-history': 'error',
  'history-ways-out': 'warning',
} as const satisfies Record<string, Severity>;

export type StateFindingCode = keyof typeof STATE_FINDING_SEVERITY;

export interface StateFinding extends Finding<StateFindingCode | AnnotationFindingCode> {
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a state diagram that can be read; docs/specs/state-diagram-format.md lists the
 * rules. Transitions come first, then states, then the diagram as a whole.
 */
export function validateStateDiagram(diagram: StateDiagram): readonly StateFinding[] {
  const states = new Map(diagram.states.map((s) => [s.id, s]));
  const findings: StateFinding[] = [];
  const report = (
    code: StateFindingCode,
    message: string,
    path: DocumentPath,
    elementId?: string,
  ) => {
    findings.push({
      severity: STATE_FINDING_SEVERITY[code],
      code,
      message,
      path,
      ...(elementId ? { elementId } : {}),
    });
  };

  /** The triggers and guards seen so far, by the state they leave. */
  const leaving = new Set<string>();
  /** How many transitions lead to and from each state. */
  const waysIn = new Map<string, number>();
  const waysOut = new Map<string, number>();
  for (const { from, to } of diagram.transitions) {
    waysOut.set(from, (waysOut.get(from) ?? 0) + 1);
    waysIn.set(to, (waysIn.get(to) ?? 0) + 1);
  }
  diagram.transitions.forEach((t, i) => {
    for (const end of ['from', 'to'] as const) {
      if (states.has(t[end])) continue;
      report(
        'unknown-state',
        `The transition "${t.id}" refers to the unknown state "${t[end]}" in "${end}"`,
        ['transitions', i, end],
        t.id,
      );
    }
    if (states.get(t.to)?.type === 'initial') {
      report(
        'transition-into-initial',
        `The transition "${t.id}" leads into an initial state`,
        ['transitions', i, 'to'],
        t.id,
      );
    }
    if (states.get(t.from)?.type === 'final') {
      report(
        'transition-out-of-final',
        `The transition "${t.id}" leaves a final state`,
        ['transitions', i, 'from'],
        t.id,
      );
    }
    // `else` is a guard like any other.
    if (states.get(t.from)?.type === 'choice' && waysOut.get(t.from)! > 1 && !t.guard?.trim()) {
      report(
        'unguarded-choice',
        `The transition "${t.id}" leaves a choice with several ways out and has no guard`,
        ['transitions', i],
        t.id,
      );
    }
    // The ways out of a fork are all taken, so they differ by where they lead.
    const to = states.get(t.from)?.type === 'fork' ? t.to : '';
    const key = JSON.stringify([t.from, t.trigger ?? '', t.guard ?? '', to]);
    if (leaving.has(key)) {
      report(
        'duplicate-transition',
        `The transition "${t.id}" has the same trigger and guard as another one from the same state`,
        ['transitions', i],
        t.id,
      );
    }
    leaving.add(key);
  });

  const parents = new Set(diagram.states.map(({ parent }) => parent));
  const cycles = firstOfCycles(diagram.states, states);
  const reached = reachedStates(diagram, states);
  const initials = new Set<string | undefined>();
  /** The states that have a history. */
  const histories = new Set<string>();
  const names = new Set<string>();

  diagram.states.forEach((s, i) => {
    const label = s.name ?? s.id;
    if (s.parent !== undefined) {
      const parent = states.get(s.parent);
      if (!parent) {
        report(
          'unknown-parent',
          `The state "${label}" lies in the unknown state "${s.parent}"`,
          ['states', i, 'parent'],
          s.id,
        );
      } else if (pseudostateOf(parent)) {
        report(
          'pseudostate-parent',
          `The state "${label}" lies in the ${pseudostateOf(parent)!.noun} "${parent.name ?? parent.id}"`,
          ['states', i, 'parent'],
          s.id,
        );
      }
    }
    const cycle = cycles.get(s.id);
    if (cycle) {
      report(
        'parent-cycle',
        `States lie in each other in a circle: ${cycle.join(' → ')}`,
        ['states', i, 'parent'],
        s.id,
      );
    }
    if (s.type === 'initial') {
      if (initials.has(s.parent)) {
        report(
          'duplicate-initial-state',
          `The state "${label}" is a second initial state of the same parent`,
          ['states', i],
          s.id,
        );
      }
      initials.add(s.parent);
    } else if (!reached.has(s.id)) {
      report(
        'unreachable-state',
        `No transition reaches the state "${label}"`,
        ['states', i],
        s.id,
      );
    }
    if (s.type === 'choice' && !(waysIn.has(s.id) && waysOut.has(s.id))) {
      const missing = [...(waysIn.has(s.id) ? [] : ['in']), ...(waysOut.has(s.id) ? [] : ['out'])];
      report(
        'incomplete-choice',
        `The choice "${label}" has no way ${missing.join(' and no way ')}`,
        ['states', i],
        s.id,
      );
    }
    if (s.type === 'fork' || s.type === 'join') {
      const into = waysIn.get(s.id) ?? 0;
      const out = waysOut.get(s.id) ?? 0;
      // A fork splits one way into several, a join brings several together into one.
      const problems =
        s.type === 'fork'
          ? [
              ...(into > 1 ? ['more than one way in'] : []),
              ...(out < 2 ? ['fewer than two ways out'] : []),
            ]
          : [
              ...(into < 2 ? ['fewer than two ways in'] : []),
              ...(out > 1 ? ['more than one way out'] : []),
            ];
      if (problems.length > 0) {
        report(
          `unbalanced-${s.type}`,
          `The ${s.type} "${label}" has ${problems.join(' and ')}`,
          ['states', i],
          s.id,
        );
      }
    }
    if (s.type === 'history') {
      // A parent that is unknown or a pseudostate is reported above.
      if (s.parent === undefined) {
        report(
          'history-outside-state',
          `The history "${label}" does not lie in a state`,
          ['states', i],
          s.id,
        );
      } else if (histories.has(s.parent)) {
        report(
          'duplicate-history',
          `The history "${label}" is a second history of the same state`,
          ['states', i],
          s.id,
        );
      } else {
        histories.add(s.parent);
      }
      if ((waysOut.get(s.id) ?? 0) > 1) {
        report(
          'history-ways-out',
          `The history "${label}" has more than one way out`,
          ['states', i],
          s.id,
        );
      }
    }
    if (s.type === 'state' && s.name !== undefined) {
      const key = JSON.stringify([s.parent ?? null, s.name]);
      if (names.has(key)) {
        report(
          'duplicate-state-name',
          `More than one state with the same parent is named "${s.name}"`,
          ['states', i, 'name'],
          s.id,
        );
      }
      names.add(key);
    }
  });

  diagram.states.forEach((s, i) => {
    if (s.type !== 'state' || !parents.has(s.id) || initials.has(s.id)) return;
    report(
      'missing-initial-state',
      `The state "${s.name ?? s.id}" has states inside but no initial state`,
      ['states', i],
      s.id,
    );
  });
  if (diagram.states.length > 0 && !initials.has(undefined)) {
    report('missing-initial-state', 'The diagram has no initial state', ['states']);
  }

  findings.push(...annotationFindings(diagram, stateDiagramAnnotations.targets(diagram)));
  return findings;
}

/**
 * For each circle of parents, its first state in the document with the names along the circle.
 */
function firstOfCycles(
  list: readonly State[],
  states: ReadonlyMap<string, State>,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  const done = new Set<string>();
  const order = new Map(list.map((s, i) => [s.id, i]));
  for (const start of list) {
    const way: State[] = [];
    let at: State | undefined = start;
    while (at && !done.has(at.id) && !way.includes(at)) {
      way.push(at);
      at = at.parent === undefined ? undefined : states.get(at.parent);
    }
    if (at && way.includes(at)) {
      const circle = way.slice(way.indexOf(at));
      const first = circle.reduce((a, b) => (order.get(b.id)! < order.get(a.id)! ? b : a));
      const from = circle.indexOf(first);
      const turned = [...circle.slice(from), ...circle.slice(0, from), first];
      result.set(
        first.id,
        turned.map((s) => s.name ?? s.id),
      );
    }
    for (const s of way) done.add(s.id);
  }
  return result;
}

/**
 * The states the diagram can be in, walked from its initial states. Entering a state enters it at
 * the initial states inside. Being in a state is also being in the states it lies in, so their
 * transitions can be taken too. A way into a history is a way into the state it lies in, and into
 * each state and final state directly inside, as any of them may have been left last. Without an
 * initial state of the diagram the start is unknown, and
 * every state that a transition from another one leads to counts as entered.
 */
function reachedStates(
  { states: list, transitions }: StateDiagram,
  states: ReadonlyMap<string, State>,
): ReadonlySet<string> {
  const top = list.filter((s) => s.type === 'initial' && s.parent === undefined);
  const entered = new Set(
    top.length > 0
      ? top.map((s) => s.id)
      : transitions.filter((t) => t.from !== t.to && states.has(t.to)).map((t) => t.to),
  );
  const initialsIn = new Map<string, string[]>();
  for (const s of list) {
    if (s.type !== 'initial' || s.parent === undefined) continue;
    initialsIn.set(s.parent, [...(initialsIn.get(s.parent) ?? []), s.id]);
  }
  /** What a history can lead back to, by the state they lie in. */
  const leftIn = new Map<string, string[]>();
  for (const s of list) {
    if (s.parent === undefined || (s.type !== 'state' && s.type !== 'final')) continue;
    const known = leftIn.get(s.parent);
    if (known) known.push(s.id);
    else leftIn.set(s.parent, [s.id]);
  }
  const targets = new Map<string, string[]>();
  for (const { from, to } of transitions) {
    if (!states.has(to)) continue;
    const known = targets.get(from);
    if (known) known.push(to);
    else targets.set(from, [to]);
  }

  const active = new Set<string>();
  const activate = (start: string) => {
    let id: string | undefined = start;
    // Stops at a state already active, which also ends a circle of parents.
    while (id !== undefined && states.has(id) && !active.has(id)) {
      active.add(id);
      for (const to of targets.get(id) ?? []) entered.add(to);
      id = states.get(id)!.parent;
    }
  };
  // A set is iterated including what is added during the loop.
  for (const id of entered) {
    activate(id);
    for (const initial of initialsIn.get(id) ?? []) entered.add(initial);
    const { type, parent } = states.get(id)!;
    if (type !== 'history' || parent === undefined || !states.has(parent)) continue;
    for (const again of [parent, ...(leftIn.get(parent) ?? [])]) entered.add(again);
  }
  return active;
}
