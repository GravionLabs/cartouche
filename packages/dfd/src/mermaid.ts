import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import {
  ancestorsOf,
  type Direction,
  type Nesting,
  nestingOf,
} from '@gravionlabs/cartouche-format';
import { dataFlowDiagramNameOf } from './annotations';
import { crossingsOf } from './crossings';
import { describeDataFlowDiagram } from './describe';
import type { DataFlowDiagram, DataFlowElement, DataFlowElementType } from './model';
import { inBoundaries } from './nesting';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/** The brackets around the label of what is no boundary: a box, a round box and a cylinder. */
const SHAPES: Record<Exclude<DataFlowElementType, 'boundary'>, readonly [string, string]> = {
  external: ['[', ']'],
  process: ['(', ')'],
  store: ['[(', ')]'],
};

/**
 * The diagram as a Mermaid `flowchart`: a boundary is a subgraph, and a flow that crosses one is a
 * thick line. Elements are named `n0`, `n1`, … in the text.
 * docs/specs/data-flow-diagram-format.md says how each is shown and what this text leaves out.
 */
export function renderDataFlowDiagramMermaid(diagram: DataFlowDiagram): string {
  const { elements, flows } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const nesting = nestingOf(inBoundaries(elements));
  const crossings = crossingsOf(diagram);
  const nameOf = (id: string) => {
    const element = byId.get(id);
    return element ? safe(element.name) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeDataFlowDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  const block = ({ id, type, name }: DataFlowElement, indent: string): string[] => {
    const alias = aliases.get(id)!;
    const label = `"${safe(name)}"`;
    if (type !== 'boundary') {
      const [open, close] = SHAPES[type];
      return [`${indent}${alias}${open}${label}${close}`];
    }
    // The elements of the nesting have no `parent` that is no boundary, but the same ids.
    const children = nesting.childrenOf.get(id) ?? [];
    return [
      `${indent}subgraph ${alias}[${label}]`,
      ...children.flatMap((child) => block(byId.get(child.id)!, `${indent}  `)),
      `${indent}end`,
    ];
  };
  lines.push(...nesting.roots.flatMap(({ id }) => block(byId.get(id)!, '  ')));

  const comments = elements
    .filter(({ description }) => description)
    .map(({ id, description }) => `  %% description of ${nameOf(id)}: ${safe(description!)}`);
  for (const { id, parent } of elements) {
    if (parent !== undefined && !nesting.parentOf.has(id)) {
      comments.push(`  %% parent of ${nameOf(id)} not shown: ${nameOf(parent)}`);
    }
  }

  for (const { id, from, to, text: what, protocol } of flows) {
    const how = protocol?.trim();
    const label = [what?.trim() ? safe(what) : '', how ? `[${safe(how)}]` : '']
      .filter(Boolean)
      .join('<br/>');
    const problem = whyNotShown(from, to, byId, nesting);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: flow ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${label && ` with ${label}`}, ${problem}`,
      );
      continue;
    }
    const arrow = crossings.has(id) ? '==>' : '-->';
    lines.push(`  ${aliases.get(from)!} ${arrow}${label && `|"${label}"|`} ${aliases.get(to)!}`);
  }

  comments.push(...mermaidAnnotations(diagram.annotations, dataFlowDiagramNameOf(diagram)));
  return `${[...lines, ...comments].join('\n')}\n`;
}

/** Why a flow cannot be drawn: Mermaid has no line between a subgraph and what lies in it. */
function whyNotShown(
  from: string,
  to: string,
  byId: ReadonlyMap<string, DataFlowElement>,
  nesting: Nesting,
): string | undefined {
  if (!byId.has(from) || !byId.has(to)) return 'an element it names does not exist';
  if (ancestorsOf(nesting, from).includes(to) || ancestorsOf(nesting, to).includes(from))
    return 'one of its ends lies in the other';
  return from === to && nesting.childrenOf.has(from)
    ? 'it leads from a boundary to itself'
    : undefined;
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
