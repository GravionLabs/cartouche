import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  parentCyclesOf,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { c4DiagramAnnotations } from './annotations';
import type { C4Diagram } from './model';
import { holdsElements, mayBeRelated } from './rules';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const C4_FINDING_SEVERITY = {
  'unknown-element': 'error',
  'boundary-relation': 'error',
  'unknown-parent': 'error',
  'parent-not-boundary': 'error',
  'parent-cycle': 'error',
  'relation-without-text': 'warning',
  'element-without-relation': 'warning',
  'duplicate-element-name': 'warning',
  'empty-boundary': 'warning',
} as const satisfies Record<string, Severity>;

export type C4FindingCode = keyof typeof C4_FINDING_SEVERITY;

export interface C4Finding extends Finding<C4FindingCode | AnnotationFindingCode> {
  /** The id of the relation, element, note or frame the finding is about. */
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
  const report = (code: C4FindingCode, message: string, path: DocumentPath, elementId: string) => {
    findings.push({ severity: C4_FINDING_SEVERITY[code], code, message, path, elementId });
  };

  diagram.relations.forEach((r, i) => {
    for (const end of ['from', 'to'] as const) {
      const element = elements.get(r[end]);
      if (!element) {
        report(
          'unknown-element',
          `The relation "${r.id}" refers to the unknown element "${r[end]}" in "${end}"`,
          ['relations', i, end],
          r.id,
        );
      } else if (!mayBeRelated(element.type)) {
        report(
          'boundary-relation',
          `The relation "${r.id}" has the boundary "${element.name}" in "${end}"`,
          ['relations', i, end],
          r.id,
        );
      }
    }
    if (!r.text) {
      report('relation-without-text', `The relation "${r.id}" has no text`, ['relations', i], r.id);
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
          'unknown-parent',
          `The ${e.type} "${e.name}" lies in the unknown element "${e.parent}"`,
          ['elements', i, 'parent'],
          e.id,
        );
      } else if (!holdsElements(parent.type)) {
        report(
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
        'parent-cycle',
        `Elements lie in each other in a circle: ${cycle.join(' → ')}`,
        ['elements', i, 'parent'],
        e.id,
      );
    }
    if (diagram.relations.length > 0 && mayBeRelated(e.type) && !related.has(e.id)) {
      report(
        'element-without-relation',
        `The ${e.type} "${e.name}" has no relation`,
        ['elements', i],
        e.id,
      );
    }
    if (names.has(e.name)) {
      report(
        'duplicate-element-name',
        `More than one element is named "${e.name}"`,
        ['elements', i, 'name'],
        e.id,
      );
    }
    names.add(e.name);
    if (holdsElements(e.type) && !holding.has(e.id)) {
      report('empty-boundary', `The boundary "${e.name}" holds nothing`, ['elements', i], e.id);
    }
  });

  findings.push(...annotationFindings(diagram, c4DiagramAnnotations.targets(diagram)));
  return findings;
}
