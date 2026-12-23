import type { DocumentPath, Finding } from '@gravionlabs/cartouche-format';
import type { ComponentDiagram, ComponentElement } from './model';
import { fitsRelationEnd, mayLieIn } from './rules';

export type ComponentFindingCode =
  | 'unknown-element'
  | 'unknown-parent'
  | 'parent-cycle'
  | 'interface-parent'
  | 'package-in-component'
  | 'not-component-to-interface'
  | 'depends-on-interface'
  | 'self-dependency'
  | 'unused-interface'
  | 'duplicate-element-name'
  | 'duplicate-relation'
  | 'provided-and-required';

export interface ComponentFinding extends Finding<ComponentFindingCode> {
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a component diagram that can be read; docs/specs/component-diagram-format.md lists
 * the rules. Relations come first, then elements. An interface that is required and not provided is
 * no finding: its provider may lie outside the diagram.
 */
export function validateComponentDiagram(diagram: ComponentDiagram): readonly ComponentFinding[] {
  const elements = new Map(diagram.elements.map((e) => [e.id, e]));
  const findings: ComponentFinding[] = [];
  const report = (
    severity: 'error' | 'warning',
    code: ComponentFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity, code, message, path, elementId });
  };

  /** The kinds and ends of the relations seen so far. */
  const between = new Set<string>();
  /** The `provides` and `requires` seen so far, as their kind and ends. */
  const interfaces = new Set<string>();
  /** The pairs of component and interface already reported as provided and required. */
  const both = new Set<string>();
  diagram.relations.forEach((r, i) => {
    for (const end of ['from', 'to'] as const) {
      const element = elements.get(r[end]);
      if (!element) {
        report(
          'error',
          'unknown-element',
          `The relation "${r.id}" refers to the unknown element "${r[end]}" in "${end}"`,
          ['relations', i, end],
          r.id,
        );
      } else if (!fitsRelationEnd(r.kind, end, element.type)) {
        report(
          'error',
          r.kind === 'depends-on' ? 'depends-on-interface' : 'not-component-to-interface',
          r.kind === 'depends-on'
            ? `The relation "${r.id}" depends on or from the interface "${element.name}"`
            : `The relation "${r.id}" ${r.kind} and has the ${element.type} "${element.name}" in "${end}"; it leads from a component to an interface`,
          ['relations', i, end],
          r.id,
        );
      }
    }
    if (r.kind === 'depends-on' && r.from === r.to) {
      report(
        'error',
        'self-dependency',
        `The relation "${r.id}" lets an element depend on itself`,
        ['relations', i],
        r.id,
      );
    }
    const key = JSON.stringify([r.kind, r.from, r.to]);
    if (between.has(key)) {
      report(
        'warning',
        'duplicate-relation',
        `The relation "${r.id}" has the same kind and elements as another one`,
        ['relations', i],
        r.id,
      );
    }
    between.add(key);

    if (r.kind === 'depends-on') return;
    const other = r.kind === 'provides' ? 'requires' : 'provides';
    const pair = JSON.stringify([r.from, r.to]);
    if (interfaces.has(JSON.stringify([other, r.from, r.to])) && !both.has(pair)) {
      both.add(pair);
      report(
        'warning',
        'provided-and-required',
        `The relation "${r.id}": "${elements.get(r.from)?.name ?? r.from}" both provides and requires "${elements.get(r.to)?.name ?? r.to}"`,
        ['relations', i],
        r.id,
      );
    }
    interfaces.add(key);
  });

  const related = new Set(diagram.relations.flatMap(({ from, to }) => [from, to]));
  const cycles = firstOfCycles(diagram.elements, elements);
  const names = new Set<string>();
  diagram.elements.forEach((e, i) => {
    if (e.parent !== undefined) {
      const parent = elements.get(e.parent);
      if (!parent) {
        report(
          'error',
          'unknown-parent',
          `The ${e.type} "${e.name}" lies in the unknown element "${e.parent}"`,
          ['elements', i, 'parent'],
          e.id,
        );
      } else if (!mayLieIn(e.type, parent.type)) {
        report(
          'error',
          parent.type === 'interface' ? 'interface-parent' : 'package-in-component',
          `The ${e.type} "${e.name}" lies in the ${parent.type} "${parent.name}"`,
          ['elements', i, 'parent'],
          e.id,
        );
      }
    }
    const cycle = cycles.get(e.id);
    if (cycle) {
      report(
        'error',
        'parent-cycle',
        `Elements lie in each other in a circle: ${cycle.join(' → ')}`,
        ['elements', i, 'parent'],
        e.id,
      );
    }
    if (e.type === 'interface' && !related.has(e.id)) {
      report(
        'warning',
        'unused-interface',
        `No relation leads to or from the interface "${e.name}"`,
        ['elements', i],
        e.id,
      );
    }
    const key = JSON.stringify([e.parent ?? null, e.type, e.name]);
    if (names.has(key)) {
      report(
        'warning',
        'duplicate-element-name',
        `More than one ${e.type} with the same parent is named "${e.name}"`,
        ['elements', i, 'name'],
        e.id,
      );
    }
    names.add(key);
  });

  return findings;
}

/**
 * Each circle of parents, by its element that comes first in the diagram, as the names along it from
 * that element back to it.
 */
function firstOfCycles(
  list: readonly ComponentElement[],
  elements: ReadonlyMap<string, ComponentElement>,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  const done = new Set<string>();
  const order = new Map(list.map((e, i) => [e.id, i]));
  for (const start of list) {
    const way = new Set<ComponentElement>();
    let at: ComponentElement | undefined = start;
    while (at && !done.has(at.id) && !way.has(at)) {
      way.add(at);
      at = at.parent === undefined ? undefined : elements.get(at.parent);
    }
    if (at && way.has(at)) {
      const circle = [...way].slice([...way].indexOf(at));
      const first = circle.reduce((a, b) => (order.get(b.id)! < order.get(a.id)! ? b : a));
      const from = circle.indexOf(first);
      const turned = [...circle.slice(from), ...circle.slice(0, from), first];
      result.set(
        first.id,
        turned.map((e) => e.name),
      );
    }
    for (const e of way) done.add(e.id);
  }
  return result;
}
