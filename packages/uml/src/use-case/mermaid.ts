import { alternativeText } from '@gravionlabs/cartouche-drawing';
import { accessibility, text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import type { Direction } from '@gravionlabs/cartouche-format';
import { useCaseDiagramNameOf } from './annotations';
import { describeUseCaseDiagram } from './describe';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelationKind } from './model';
import { systemsOf } from './systems';

const DIRECTIONS: Record<Direction, string> = {
  'top-bottom': 'TB',
  'bottom-top': 'BT',
  'left-right': 'LR',
  'right-left': 'RL',
};

/** The line of each kind, and the text on it before the `label`. */
const LINES: Record<UseCaseRelationKind, { readonly arrow: string; readonly text: string }> = {
  association: { arrow: '---', text: '' },
  include: { arrow: '-.->', text: '«include»' },
  extend: { arrow: '-.->', text: '«extend»' },
  generalization: { arrow: '-->', text: 'is a' },
};

/**
 * The diagram as a Mermaid `flowchart`, as Mermaid has no use case diagram. Elements are named `n0`,
 * `n1`, … in the text. docs/specs/use-case-diagram-format.md says what a flowchart cannot show and
 * what this text leaves out.
 */
export function renderUseCaseDiagramMermaid(diagram: UseCaseDiagram): string {
  const { elements, relations } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const aliases = new Map(elements.map(({ id }, i) => [id, `n${i}`]));
  const systems = systemsOf(elements);
  const inSystem = new Set([...systems.values()].flat());
  const nameOf = (id: string) => {
    const element = byId.get(id);
    return element ? safe(element.name) : `${safe(id)} (unknown)`;
  };

  const lines = [`flowchart ${DIRECTIONS[diagram.direction ?? 'top-bottom']}`];
  const alternative = alternativeText(diagram, describeUseCaseDiagram(diagram));
  lines.push(...accessibility(diagram.name, alternative).map(withoutDirection));

  const block = (element: UseCaseElement, indent: string): string[] => {
    const alias = aliases.get(element.id)!;
    const name = safe(element.name);
    switch (element.type) {
      case 'use-case':
        return [`${indent}${alias}(["${name}"])`];
      case 'actor': {
        const stereotype = element.stereotype?.trim();
        const above = stereotype ? `«${safe(stereotype)}»<br/>` : '';
        return [`${indent}${alias}(("${above}${name}"))`];
      }
      case 'system':
        return [
          `${indent}subgraph ${alias}["${name}"]`,
          ...systems.get(element)!.flatMap((useCase) => block(useCase, `${indent}  `)),
          `${indent}end`,
        ];
    }
  };
  lines.push(
    ...elements
      .filter((element) => !inSystem.has(element))
      .flatMap((element) => block(element, '  ')),
  );

  const comments = elements
    .filter(({ description }) => description)
    .map(
      ({ id, description }) =>
        `  %% not shown: description of ${nameOf(id)}: ${safe(description!)}`,
    );

  /** Whether the one is a system and the other a use case in it. */
  const holds = (system: UseCaseElement, useCase: UseCaseElement) =>
    systems.get(system)?.includes(useCase) ?? false;

  for (const relation of relations) {
    const { id, kind, from, to } = relation;
    const { arrow, text: fixed } = LINES[kind];
    const given = relation.label?.trim();
    const source = byId.get(from);
    const target = byId.get(to);
    const problem =
      !source || !target
        ? 'an element it names does not exist'
        : holds(source, target) || holds(target, source)
          ? 'one of its ends lies in the other'
          : undefined;
    if (problem !== undefined) {
      comments.push(
        `  %% not shown: ${kind} relation ${safe(id)} from ${nameOf(from)} to ${nameOf(to)}` +
          `${given ? ` with ${safe(given)}` : ''}, ${problem}`,
      );
      continue;
    }
    const label = [fixed, given ? safe(given) : ''].filter(Boolean).join(' ');
    lines.push(`  ${aliases.get(from)!} ${arrow}${label && `|"${label}"|`} ${aliases.get(to)!}`);
  }

  comments.push(...mermaidAnnotations(diagram.annotations, useCaseDiagramNameOf(diagram)));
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
