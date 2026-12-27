import { comment, frame, text } from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import type { ActivityDiagram, ActivityNode } from './model';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

/** A space that does not break, as PlantUML text. */
const SPACE = '<U+00A0>';

/**
 * The diagram as PlantUML text between `@startuml` and `@enduml`, with the name as title, in the
 * legacy activity syntax with free arrows.
 *
 * - An action is a text with the alias `n0`, `n1`, …, a fork is the synchronization bar `===n0===`,
 *   initial and final nodes are `(*)` and a lane is a `partition`, also one without nodes.
 * - A decision is written like an action, with its name (without one, empty) and the alias, and its
 *   flows with their guards. The legacy syntax shows a diamond only within `if`, which free arrows
 *   cannot lead to, so a comment names each decision.
 * - The syntax has no statement that only declares a node, so each action, decision and fork is
 *   declared by a hidden arrow to itself, within the `partition` of its lane. It then stands there,
 *   also without any flow.
 * - A flow is an arrow `-->`, with `[guard]` when it has one. `(*)` comes to be in the `partition`
 *   around the first arrow that names it.
 * - A lane with the name of an earlier one, or of an alias, `start` or `end`, gets spaces after its
 *   name, as PlantUML would otherwise take both for one.
 *
 * PlantUML cannot show the following, which is written as a comment:
 *
 * - the description of the diagram
 * - the directions `bottom-top` and `right-left`; the layout goes down or to the right instead
 * - the description of a node
 * - a decision as a diamond
 * - a second initial or final node: there is one start and one end, which take the flows of all
 * - an initial or final node without a flow that is shown, as `(*)` stands only at an arrow
 * - a lane of a start or end that the first arrow naming it cannot give, because it names both and
 *   their lanes differ
 * - a flow whose `from` or `to` names no node, which would otherwise invent one
 * - a flow into an initial node or out of a final node, as `(*)` would mean the other one there
 *
 * Left out without a comment are what only Cartouche uses: ids except in those comments, positions
 * and spacing, the order of the lanes, a lane of a node that does not exist, and the colors, as the
 * text has no styles. Line breaks within a name or text become spaces.
 */
export function renderActivityDiagramPlantUml(diagram: ActivityDiagram): string {
  const { nodes, flows, direction } = diagram;
  const lanes = diagram.lanes ?? [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const aliases = new Map(nodes.map(({ id }, i) => [id, `n${i}`]));
  const nameOf = (id: string) => {
    const node = byId.get(id);
    if (!node) return `${id} (unknown)`;
    return node.name || `the ${node.type} node ${id}`;
  };
  const refOf = ({ id, type }: ActivityNode) => {
    if (type === 'initial' || type === 'final') return '(*)';
    return type === 'fork' ? `===${aliases.get(id)!}===` : aliases.get(id)!;
  };
  /** Why a flow cannot be an arrow; nothing when it can. */
  const hidden = (from?: ActivityNode, to?: ActivityNode): string | undefined => {
    if (!from || !to) return 'a node it names does not exist';
    if (to.type === 'initial') return 'PlantUML has no arrow into an initial node';
    if (from.type === 'final') return 'PlantUML has no arrow out of a final node';
    return undefined;
  };

  // The initial node that `(*)` stands for as the source of an arrow, the final node as its target.
  const drawn = flows.flatMap((flow) => {
    const from = byId.get(flow.from);
    const to = byId.get(flow.to);
    return hidden(from, to) ? [] : [{ from: from!, to: to! }];
  });
  const shown = new Set(drawn.flatMap(({ from, to }) => [from.id, to.id]));
  const points = {
    initial: nodes.find((node) => node.type === 'initial' && shown.has(node.id)),
    final: nodes.find((node) => node.type === 'final' && shown.has(node.id)),
  };

  const lines: string[] = [];
  if (diagram.description) lines.push(comment(`description: ${diagram.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const declare = (node: ActivityNode): string[] => {
    const { id, type, name, description } = node;
    const own: string[] = [];
    if (description) own.push(comment(`description of ${nameOf(id)} not shown: ${description}`));
    if (type === 'initial' || type === 'final') {
      const point = points[type];
      if (!shown.has(id)) {
        own.push(comment(`${type} node ${id} not shown: no flow that is shown names it`));
      } else if (point !== node) {
        const one = type === 'initial' ? 'start' : 'end';
        own.push(
          comment(`${type} node ${id} not shown apart: it is the one ${one} of ${point!.id}`),
        );
      }
      return own;
    }
    if (type === 'decision') {
      own.push(comment(`decision ${nameOf(id)} is shown as an activity, not as a diamond`));
    }
    const ref = refOf(node);
    const first = type === 'fork' ? ref : `"${text(name ?? '')}" as ${ref}`;
    return [...own, `${first} -[hidden]-> ${ref}`];
  };

  const taken = new Set(['start', 'end', ...aliases.values()]);
  const labels = new Map<string, string>();
  const members = new Map(lanes.map(({ id }) => [id, [] as string[]]));
  const outside: string[] = [];
  for (const node of nodes) {
    const lane = node.lane === undefined ? undefined : members.get(node.lane);
    if (lane) lane.push(...declare(node).map((line) => `  ${line}`));
    else outside.push(...declare(node));
  }
  for (const { id, name } of lanes) {
    let label = text(name);
    while (taken.has(label)) label += SPACE;
    taken.add(label);
    labels.set(id, label);
    lines.push(`partition "${label}" {`, ...members.get(id)!, '}');
  }
  lines.push(...outside);

  // After all declarations, so that no arrow names a node before it is declared.
  const placed = new Set<string>();
  const laneOf = ({ lane }: ActivityNode) => (labels.has(lane ?? '') ? lane : undefined);
  for (const flow of flows) {
    const from = byId.get(flow.from);
    const to = byId.get(flow.to);
    const reason = hidden(from, to);
    if (reason) {
      const guard = flow.guard ? ` with [${flow.guard}]` : '';
      lines.push(
        comment(
          `flow ${flow.id} from ${nameOf(flow.from)} to ${nameOf(flow.to)}${guard} not shown: ${reason}`,
        ),
      );
      continue;
    }
    // The start and the end that this arrow is the first to name, with their lanes.
    const first: ActivityNode[] = [];
    for (const [end, point] of [
      [from!, points.initial],
      [to!, points.final],
    ] as const) {
      if (point && end.type === point.type && !placed.has(end.type)) {
        placed.add(end.type);
        first.push(point);
      }
    }
    const lane = first.map(laneOf).find((id) => id !== undefined);
    for (const point of first) {
      if (laneOf(point) !== lane) {
        lines.push(comment(`lane of ${point.type} node ${point.id} not shown`));
      }
    }
    const guard = flow.guard ? `[${text(flow.guard)}]` : '';
    const arrow = `${refOf(from!)} -->${guard} ${refOf(to!)}`;
    if (lane === undefined) lines.push(arrow);
    else lines.push(`partition "${labels.get(lane)!}" {`, `  ${arrow}`, '}');
  }
  return frame(diagram.name, lines);
}
