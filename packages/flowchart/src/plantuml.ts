import { comment, frame, text, plantUmlAnnotations } from '@gravionlabs/cartouche-drawing/plantuml';
import type { Direction } from '@gravionlabs/cartouche-format';
import { flowchartNameOf } from './annotations';
import type { Flowchart, FlowchartLine, FlowchartNode, FlowchartShape } from './model';
import { groupNesting } from './nesting';

/** PlantUML lays out downwards or to the right only. */
const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'top to bottom direction',
  'bottom-top': 'top to bottom direction',
  'left-right': 'left to right direction',
  'right-left': 'left to right direction',
};

const KEYWORDS: Record<FlowchartShape, string> = {
  process: 'rectangle',
  decision: 'hexagon',
  terminator: 'usecase',
  'input-output': 'rectangle',
  database: 'database',
  subprocess: 'rectangle',
  circle: 'circle',
};

/** PlantUML has no element of these shapes, so a comment names them. */
const WITHOUT_ELEMENT: readonly FlowchartShape[] = ['input-output', 'subprocess'];

const STYLES = { dotted: '[dotted]', thick: '[bold]' } as const;

/**
 * The flowchart as PlantUML text between `@startuml` and `@enduml`, with the name as title, made of
 * plain elements. Nodes are named `n0`, `n1`, … in the text. docs/specs/flowchart-format.md says how
 * each is shown, what is written as a comment and what is left out.
 */
export function renderFlowchartPlantUml(flowchart: Flowchart): string {
  const { nodes, direction } = flowchart;
  const lines: string[] = [];
  if (flowchart.description) lines.push(comment(`description: ${flowchart.description}`));
  if (direction === 'bottom-top' || direction === 'right-left') {
    lines.push(comment(`direction: ${direction}`));
  }
  if (direction) lines.push(DIRECTIONS[direction]);

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const aliases = new Map(nodes.map(({ id }, i) => [id, `n${i}`]));
  const nesting = groupNesting(nodes);

  const block = (node: FlowchartNode, indent: string): string[] => {
    const alias = aliases.get(node.id)!;
    const own: string[] = [];
    // The nodes of the nesting have no `parent` that cannot be shown, so it is read from these.
    const { parent } = byId.get(node.id)!;
    if (parent !== undefined && !nesting.parentOf.has(node.id)) {
      const holder = byId.get(parent)?.text ?? parent;
      own.push(`${indent}${comment(`parent of ${alias} not shown: ${holder}`)}`);
    }
    if (node.shape && WITHOUT_ELEMENT.includes(node.shape)) {
      own.push(`${indent}${comment(`shape of ${alias} not shown: ${node.shape}`)}`);
    }
    const children = nesting.childrenOf.get(node.id) ?? [];
    // An empty package shows its internal name as its title once there are other nodes; a folder
    // shows the text only.
    const groupKeyword = children.length === 0 ? 'folder' : 'package';
    const keyword = node.type === 'group' ? groupKeyword : KEYWORDS[node.shape ?? 'process'];
    const head = `${indent}${keyword} "${text(node.text)}" as ${alias}`;
    if (children.length === 0) return [...own, head];
    return [
      ...own,
      `${head} {`,
      ...children.flatMap((child) => block(child, `${indent}  `)),
      `${indent}}`,
    ];
  };
  lines.push(...nesting.roots.flatMap((node) => block(node, '')));

  // After all nodes, so that none is made anew within a block by a line that names it.
  for (const line of flowchart.lines) {
    const from = aliases.get(line.from);
    const to = aliases.get(line.to);
    const said = line.text?.trim();
    if (from === undefined || to === undefined) {
      lines.push(
        comment(`line from ${line.from} to ${line.to}${said ? ` with ${said}` : ''}: unknown node`),
      );
      continue;
    }
    lines.push(`${from} ${linkOf(line)} ${to}${said ? ` : ${text(said)}` : ''}`);
  }
  lines.push(...plantUmlAnnotations(flowchart.annotations, flowchartNameOf(flowchart)));
  return frame(flowchart.name, lines);
}

/** `-->`, with the style within the two dashes and an arrow at none, one or both ends. */
function linkOf({ style, arrow }: FlowchartLine): string {
  const head = arrow === 'none' ? '' : '>';
  return `${arrow === 'both' ? '<' : ''}-${style ? STYLES[style] : ''}-${head}`;
}
