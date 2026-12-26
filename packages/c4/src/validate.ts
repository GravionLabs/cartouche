import { type DocumentPath, type Finding, parentCyclesOf } from '@gravionlabs/cartouche-format';
import type { C4Diagram } from './model';
import { holdsElements, mayBeRelated } from './rules';

export type C4FindingCode =
  | 'unknown-element'
  | 'boundary-relation'
  | 'unknown-parent'
  | 'parent-not-boundary'
  | 'parent-cycle'
  | 'relation-without-text'
  | 'element-without-relation'
  | 'duplicate-element-name'
  | 'empty-boundary';

export interface C4Finding extends Finding<C4FindingCode> {
  /** The id of the relation or element the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a C4 diagram that can be read; docs/specs/c4-diagram-format.md lists the rules.
 * Relations come first, then elements.
 */
export function validateC4Diagram(diagram: C4Diagram): readonly C4Finding[] {
  const elements = new Map(diagram.elements.map((e) => [e.id, e]));
  const findings: C4Finding[] = [];
  const report = (
    severity: 'error' | 'warning',
    code: C4FindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity, code, message, path, elementId });
  };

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
      } else if (!mayBeRelated(element.type)) {
        report(
          'error',
          'boundary-relation',
          `The relation "${r.id}" has the boundary "${element.name}" in "${end}"`,
          ['relations', i, end],
          r.id,
        );
      }
    }
    if (!r.text) {
      report(
        'warning',
        'relation-without-text',
        `The relation "${r.id}" has no text`,
        ['relations', i],
        r.id,
      );
    }
  });

  const related = new Set(diagram.relations.flatMap(({ from, to }) => [from, to]));
  const holding = new Set(diagram.elements.map(({ parent }) => parent));
  const cycles = parentCyclesOf(diagram.elements);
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
      } else if (!holdsElements(parent.type)) {
        report(
          'error',
          'parent-not-boundary',
          `The ${e.type} "${e.name}" lies in the ${parent.type} "${parent.name}", which is no boundary`,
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
    if (diagram.relations.length > 0 && mayBeRelated(e.type) && !related.has(e.id)) {
      report(
        'warning',
        'element-without-relation',
        `The ${e.type} "${e.name}" has no relation`,
        ['elements', i],
        e.id,
      );
    }
    if (names.has(e.name)) {
      report(
        'warning',
        'duplicate-element-name',
        `More than one element is named "${e.name}"`,
        ['elements', i, 'name'],
        e.id,
      );
    }
    names.add(e.name);
    if (holdsElements(e.type) && !holding.has(e.id)) {
      report(
        'warning',
        'empty-boundary',
        `The boundary "${e.name}" holds nothing`,
        ['elements', i],
        e.id,
      );
    }
  });

  return findings;
}
