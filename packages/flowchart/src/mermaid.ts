import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Direction } from '@gravionlabs/cartouche-format';
import { flowchartNameOf } from './annotations';
import { describeFlowchart } from './describe';
import type { Flowchart, FlowchartLine, FlowchartNode, FlowchartShape } from './model';
import { groupNesting, joinsOwnGroup } from './nesting';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/** What stands before and after the label of a node. */
const SHAPES: Record<FlowchartShape, readonly [string, string]> = {
  process: ['[', ']'],
  decision: ['{', '}'],
  terminator: ['([', '])'],
  'input-output': ['[/', '/]'],
  database: ['[(', ')]'],
  subprocess: ['[[', ']]'],
  circle: ['((', '))'],
};

/** A link without arrow, with one at its end and with one at each end. */
const LINKS = {
  solid: { none: '---', end: '-->', both: '<-->' },
  dotted: { none: '-.-', end: '-.->', both: '<-.->' },
  thick: { none: '===', end: '==>', both: '<==>' },
} as const;

/**
 * The flowchart as a Mermaid `flowchart`, with a subgraph for each group. Nodes are named `n0`,
 * `n1`, … in the text. docs/specs/flowchart-format.md says what is written as a comment and what is
 * left out.
 */
export function renderFlowchartMermaid(flowchart: Flowchart): string {
  const { nodes, lines: connections } = flowchart;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const aliases = new Map(nodes.map(({ id }, i) => [id, `n${i}`]));
  const nesting = groupNesting(nodes);
  const nameOf = (id: string) => {
    const node = byId.get(id);
    return node ? safe(node.text) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[flowchart.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(flowchart, describeFlowchart(flowchart));
  lines.push(...accessibility(flowchart.name, alternative).map(withoutDirection));
  const comments: string[] = [];

  const block = (node: FlowchartNode, indent: string): string[] => {
    const alias = aliases.get(node.id)!;
    // The nodes of the nesting have no `parent` that cannot be shown, so it is read from these.
    const { parent } = byId.get(node.id)!;
    if (parent !== undefined && !nesting.parentOf.has(node.id)) {
      comments.push(`  %% not shown: ${safe(node.text)} lies in ${nameOf(parent)}`);
    }
    const label = `"${safe(node.text)}"`;
    if (node.type !== 'group') {
      const [open, close] = SHAPES[node.shape ?? 'process'];
      return [`${indent}${alias}${open}${label}${close}`];
    }
    return [
      `${indent}subgraph ${alias}[${label}]`,
      ...(nesting.childrenOf.get(node.id) ?? []).flatMap((child) => block(child, `${indent}  `)),
      `${indent}end`,
    ];
  };
  lines.push(...nesting.roots.flatMap((node) => block(node, '  ')));

  for (const line of connections) {
    const { id, from, to, style, arrow } = line;
    const label = line.text?.trim() ? safe(line.text) : '';
    const problem = whyNotShown(line);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: line ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${label && ` with ${label}`}, ${problem}`,
      );
      continue;
    }
    const link = LINKS[style ?? 'solid'][arrow ?? 'end'];
    lines.push(`  ${aliases.get(from)!} ${link}${label && `|"${label}"|`} ${aliases.get(to)!}`);
  }

  function whyNotShown(line: FlowchartLine): string | undefined {
    if (!byId.has(line.from) || !byId.has(line.to)) return 'a node it names does not exist';
    if (joinsOwnGroup(nesting, line)) return 'one of its ends lies in the other';
    // Mermaid cannot draw a line from a subgraph with something inside to itself.
    return line.from === line.to && nesting.childrenOf.has(line.from)
      ? 'it leads from a group to itself'
      : undefined;
  }

  comments.push(...mermaidAnnotations(flowchart.annotations, flowchartNameOf(flowchart)));
  return `${[...lines, ...comments].join('\n')}\n`;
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
