import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import {
  type Direction,
  ancestorsOf,
  nestingOf,
  type Nesting,
} from '@gravionlabs/cartouche-format';
import { componentDiagramNameOf } from './annotations';
import { describeComponentDiagram } from './describe';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

const ARROWS: Record<ComponentRelation['kind'], string> = {
  provides: '---',
  requires: '-->',
  'depends-on': '-.->',
};

/**
 * The diagram as a Mermaid `flowchart`, as Mermaid has no component diagram. Elements are named
 * `n0`, `n1`, … in the text. docs/specs/component-diagram-format.md says what a flowchart cannot show
 * and what this text leaves out.
 */
export function renderComponentDiagramMermaid(diagram: ComponentDiagram): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  // Nothing lies in an interface, so such a `parent` is none.
  const nesting = nestingOf(
    elements.map((element) =>
      element.parent !== undefined && byId.get(element.parent)?.type === 'interface'
        ? { ...element, parent: undefined }
        : element,
    ),
  );
  const nameOf = (id: string) => {
    const element = byId.get(id);
    return element ? safe(element.name) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeComponentDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  const block = (element: ComponentElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    if (element.type === 'interface') return [`${indent}${alias}(("${safe(element.name)}"))`];
    const stereotype = element.stereotype?.trim();
    const label = `${stereotype ? `«${safe(stereotype)}»<br/>` : ''}${safe(element.name)}`;
    if (element.type !== 'package' && !nesting.childrenOf.has(element.id))
      return [`${indent}${alias}["${label}"]`];
    return [
      `${indent}subgraph ${alias}["${label}"]`,
      ...(nesting.childrenOf.get(element.id) ?? []).flatMap((child) =>
        block(byId.get(child.id)!, `${indent}  `),
      ),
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

  for (const relation of relations) {
    const { id, kind, from, to } = relation;
    const given = relation.label?.trim();
    const label = given || (kind === 'depends-on' ? '' : kind);
    const problem = whyNotShown(byId.get(from), byId.get(to), nesting);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: ${kind} relation ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${given ? ` with ${safe(given)}` : ''}, ${problem}`,
      );
      continue;
    }
    lines.push(
      `  ${aliases.get(from)!} ${ARROWS[kind]}${label && `|"${safe(label)}"|`} ${aliases.get(to)!}`,
    );
  }

  comments.push(...mermaidAnnotations(diagram.annotations, componentDiagramNameOf(diagram)));
  return `${[...lines, ...comments].join('\n')}\n`;
}

function whyNotShown(
  from: ComponentElement | undefined,
  to: ComponentElement | undefined,
  nesting: Nesting,
): string | undefined {
  if (!from || !to) return 'an element it names does not exist';
  const lies = (a: ComponentElement, b: ComponentElement) =>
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
