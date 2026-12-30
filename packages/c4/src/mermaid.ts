import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Direction } from '@gravionlabs/cartouche-format';
import { c4DiagramNameOf } from './annotations';
import { describeC4Diagram } from './describe';
import type { C4Diagram, C4Element, C4ElementType } from './model';
import { liesIn, nestingOf, type C4Nesting } from './nesting';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

const TYPES: Record<C4ElementType, string> = {
  person: 'Person',
  system: 'Software system',
  container: 'Container',
  boundary: 'Boundary',
};

/** How the elements outside of what is described look. */
const EXTERNAL = 'classDef external fill:#8a8a8a,stroke:#5f5f5f,color:#ffffff';

/**
 * The diagram as a Mermaid `flowchart`, as the C4 syntax of Mermaid is experimental. Elements are
 * named `n0`, `n1`, … in the text. docs/specs/c4-diagram-format.md says how each is shown and what
 * this text leaves out.
 */
export function renderC4DiagramMermaid(diagram: C4Diagram): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const nesting = nestingOf(elements);
  const nameOf = (id: string) => {
    const element = byId.get(id);
    return element ? safe(element.name) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeC4Diagram(diagram, nesting));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  const block = (element: C4Element, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const technology = element.technology?.trim();
    const type = `[${TYPES[element.type]}${technology ? `: ${safe(technology)}` : ''}]`;
    const label = `"${safe(element.name)}<br/>${type}"`;
    if (element.type !== 'boundary') return [`${indent}${alias}${shaped(element, label)}`];
    return [
      `${indent}subgraph ${alias}[${label}]`,
      ...(nesting.childrenOf.get(element.id) ?? []).flatMap((child) => block(child, `${indent}  `)),
      `${indent}end`,
    ];
  };
  lines.push(...nesting.roots.flatMap((element) => block(element, '  ')));

  const comments = elements
    .filter(({ description }) => description)
    .map(({ id, description }) => `  %% description of ${nameOf(id)}: ${safe(description!)}`);

  for (const { id, from, to, text: what, technology } of relations) {
    const how = technology?.trim();
    const label = [what?.trim() ? safe(what) : '', how ? `[${safe(how)}]` : '']
      .filter(Boolean)
      .join('<br/>');
    const problem = whyNotShown(from, to, byId, nesting);
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: relation ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${label && ` with ${label}`}, ${problem}`,
      );
      continue;
    }
    lines.push(`  ${aliases.get(from)!} -->${label && `|"${label}"|`} ${aliases.get(to)!}`);
  }

  const external = elements.filter((e) => e.external).map(({ id }) => aliases.get(id)!);
  if (external.length > 0) {
    lines.push(`  ${EXTERNAL}`, `  class ${external.join(',')} external`);
  }

  comments.push(...mermaidAnnotations(diagram.annotations, c4DiagramNameOf(diagram)));
  return `${[...lines, ...comments].join('\n')}\n`;
}

/** A person is a stadium, a database a cylinder, a queue a box with doubled sides. */
function shaped({ type, shape }: C4Element, label: string): string {
  if (type === 'person') return `([${label}])`;
  if (shape === 'database') return `[(${label})]`;
  if (shape === 'queue') return `[[${label}]]`;
  return `[${label}]`;
}

function whyNotShown(
  from: string,
  to: string,
  byId: ReadonlyMap<string, C4Element>,
  nesting: C4Nesting,
): string | undefined {
  if (!byId.has(from) || !byId.has(to)) return 'an element it names does not exist';
  if (liesIn(nesting, from, to) || liesIn(nesting, to, from))
    return 'one of its ends lies in the other';
  // Mermaid cannot draw a line from a subgraph with something inside to itself.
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
