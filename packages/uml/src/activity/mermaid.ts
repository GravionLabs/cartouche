import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Direction } from '@gravionlabs/cartouche-format';
import { describeActivityDiagram } from './describe';
import type { ActivityDiagram, ActivityNode } from './model';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/**
 * The diagram as a Mermaid `flowchart`, as Mermaid has no activity diagram. Nodes are named `n0`,
 * `n1`, … in the text. docs/specs/activity-diagram-format.md says what a flowchart cannot show and
 * what this text leaves out.
 */
export function renderActivityDiagramMermaid(diagram: ActivityDiagram): string {
  const { nodes, flows } = diagram;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const aliases = new Map(nodes.map(({ id }, i) => [id, `n${i}`]));
  const comments: string[] = [];

  const nameOf = (id: string) => {
    const node = byId.get(id);
    if (!node) return `${safe(id)} (unknown)`;
    return node.name ? safe(node.name) : `the ${node.type} node ${safe(id)}`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeActivityDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  for (const node of nodes) {
    lines.push(`  ${aliases.get(node.id)!}${shape(node)}`);
    if (node.description) {
      comments.push(`  %% not shown: description of ${nameOf(node.id)}: ${safe(node.description)}`);
    }
  }

  for (const flow of flows) {
    const from = aliases.get(flow.from);
    const to = aliases.get(flow.to);
    const guard = flow.guard ? `[${safe(flow.guard)}]` : '';
    if (from === undefined || to === undefined) {
      comments.push(
        `  %% not shown: flow ${safe(flow.id)} from ${nameOf(flow.from)} to ${nameOf(flow.to)}` +
          `${guard && ` with ${guard}`}, a node it names does not exist`,
      );
      continue;
    }
    lines.push(`  ${from} -->${guard && `|"${guard}"|`} ${to}`);
  }

  return `${[...lines, ...comments].join('\n')}\n`;
}

/** What follows the alias of a node: its shape and, where the shape has room for one, its name. */
function shape({ type, name }: ActivityNode): string {
  switch (type) {
    case 'action':
      return `("${safe(name ?? '')}")`;
    case 'decision':
      return `{"${safe(name ?? '')}"}`;
    case 'initial':
      return '@{ shape: f-circ }';
    case 'final':
      return '@{ shape: fr-circ }';
    case 'fork':
      return '@{ shape: fork }';
  }
}

/**
 * A name or text. Mermaid reads `direction tb` in any case as a statement, wherever it stands, and
 * takes a list at the start of a label as Markdown that it cannot draw.
 */
function safe(value: string): string {
  // Mermaid refuses an empty label, so a text of only spaces is one that does not break.
  return withoutDirection(text(value.trim()) || '#160;')
    .replace(/^([-+])/, (sign) => `#${sign.charCodeAt(0)};`)
    .replace(/^(\d+)\./, '$1#46;');
}

function withoutDirection(line: string): string {
  return line.replace(/(direction) (?=tb|bt|lr|rl|td)/gi, '$1#32;');
}
