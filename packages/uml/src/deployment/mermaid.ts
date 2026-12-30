import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import {
  type Direction,
  ancestorsOf,
  nestingOf,
  type Nesting,
} from '@gravionlabs/cartouche-format';
import { deploymentDiagramNameOf } from './annotations';
import { describeDeploymentDiagram } from './describe';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelation } from './model';
import { mayLieIn } from './rules';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/** A communication path has no direction. */
const ARROWS: Record<DeploymentRelation['kind'], string> = {
  'communication-path': '---',
  'depends-on': '-.->',
};

/**
 * The diagram as a Mermaid `flowchart`, as Mermaid has no deployment diagram. Elements are named
 * `n0`, `n1`, … in the text. docs/specs/deployment-diagram-format.md says what a flowchart cannot
 * show and what this text leaves out.
 */
export function renderDeploymentDiagramMermaid(diagram: DeploymentDiagram): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  // Nothing lies in an artifact, so such a `parent` is none.
  const nesting = nestingOf(
    elements.map((element) => {
      const parent = element.parent === undefined ? undefined : byId.get(element.parent);
      return parent && !mayLieIn(element.type, parent.type)
        ? { ...element, parent: undefined }
        : element;
    }),
  );
  const nameOf = (id: string) => {
    const element = byId.get(id);
    return element ? safe(element.name) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeDeploymentDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  const block = (element: DeploymentElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    if (element.type === 'artifact') return [`${indent}${alias}[/"${safe(element.name)}"/]`];
    const stereotype = element.stereotype?.trim();
    const label = `${stereotype ? `«${safe(stereotype)}»<br/>` : ''}${safe(element.name)}`;
    const children = nesting.childrenOf.get(element.id);
    if (!children) return [`${indent}${alias}[["${label}"]]`];
    return [
      `${indent}subgraph ${alias}["${label}"]`,
      ...children.flatMap((child) => block(byId.get(child.id)!, `${indent}  `)),
      `${indent}end`,
    ];
  };
  lines.push(...nesting.roots.flatMap(({ id }) => block(byId.get(id)!, '  ')));

  const comments = elements
    .filter(({ description }) => description)
    .map(
      ({ id, description }) =>
        `  %% not shown: description of ${nameOf(id)}: ${safe(description!)}`,
    );

  for (const { id, kind, from, to, label } of relations) {
    const given = label?.trim();
    const problem = whyNotShown(byId.get(from), byId.get(to), nesting);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: ${kind} relation ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${given ? ` with ${safe(given)}` : ''}, ${problem}`,
      );
      continue;
    }
    lines.push(
      `  ${aliases.get(from)!} ${ARROWS[kind]}${given ? `|"${safe(given)}"|` : ''} ${aliases.get(to)!}`,
    );
  }

  comments.push(...mermaidAnnotations(diagram.annotations, deploymentDiagramNameOf(diagram)));
  return `${[...lines, ...comments].join('\n')}\n`;
}

function whyNotShown(
  from: DeploymentElement | undefined,
  to: DeploymentElement | undefined,
  nesting: Nesting,
): string | undefined {
  if (!from || !to) return 'an element it names does not exist';
  const lies = (a: DeploymentElement, b: DeploymentElement) =>
    ancestorsOf(nesting, a.id).includes(b.id);
  return lies(from, to) || lies(to, from) ? 'one of its ends lies in the other' : undefined;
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
