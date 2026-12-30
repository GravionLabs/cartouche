import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { useCaseDiagramAnnotations } from './annotations';
import type { UseCaseDiagram, UseCaseElement } from './model';
import { fitsEnd, fitsPair, isAcyclic, mayLieIn, successors, wayBetween } from './rules';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const USE_CASE_FINDING_SEVERITY = {
  'unknown-element': 'error',
  'unknown-parent': 'error',
  'parent-not-system': 'error',
  'only-use-case-in-system': 'error',
  'self-relation': 'error',
  'system-relation': 'error',
  'association-not-actor-and-use-case': 'error',
  'not-between-use-cases': 'error',
  'generalization-of-different-types': 'error',
  'generalization-cycle': 'error',
  'include-cycle': 'error',
  'unused-use-case': 'warning',
  'unused-actor': 'warning',
  'duplicate-element-name': 'warning',
  'duplicate-relation': 'warning',
} as const satisfies Record<string, Severity>;

export type UseCaseFindingCode = keyof typeof USE_CASE_FINDING_SEVERITY;

export interface UseCaseFinding extends Finding<UseCaseFindingCode | AnnotationFindingCode> {
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a use case diagram that can be read; docs/specs/use-case-diagram-format.md lists
 * the rules. Relations come first, then elements, then notes and frames. Relations that run in a circle are reported once
 * for all that are connected both ways, at the first of them.
 */
export function validateUseCaseDiagram(diagram: UseCaseDiagram): readonly UseCaseFinding[] {
  const elements = new Map(diagram.elements.map((e) => [e.id, e]));
  const findings: UseCaseFinding[] = [];
  const report = (
    code: UseCaseFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity: USE_CASE_FINDING_SEVERITY[code], code, message, path, elementId });
  };

  const known = diagram.relations.filter((r) => elements.has(r.from) && elements.has(r.to));
  const next = {
    include: successors(known, 'include'),
    generalization: successors(known, 'generalization'),
  };
  /** The elements of the circles reported so far, by the kind of their relations. */
  const inCircle = { include: new Set<string>(), generalization: new Set<string>() };
  /** The kinds and ends of the relations seen so far. */
  const between = new Set<string>();

  diagram.relations.forEach((r, i) => {
    const relationError = (code: UseCaseFindingCode, message: string, path: DocumentPath) =>
      report(code, `The relation "${r.id}" ${message}`, path, r.id);
    const source = elements.get(r.from);
    const target = elements.get(r.to);
    for (const [end, element] of [
      ['from', source],
      ['to', target],
    ] as const) {
      if (!element) {
        relationError('unknown-element', `refers to the unknown element "${r[end]}" in "${end}"`, [
          'relations',
          i,
          end,
        ]);
      } else if (element.type === 'system') {
        relationError(
          'system-relation',
          `has the system "${element.name}" in "${end}"; a system has no relations`,
          ['relations', i, end],
        );
      }
    }
    if (source && r.from === r.to) {
      relationError('self-relation', `connects "${source.name}" with itself`, ['relations', i]);
    } else if (source && target && source.type !== 'system' && target.type !== 'system') {
      if (r.kind === 'include' || r.kind === 'extend') {
        for (const [end, element] of [
          ['from', source],
          ['to', target],
        ] as const) {
          if (fitsEnd(r.kind, element.type)) continue;
          relationError(
            'not-between-use-cases',
            `is an ${r.kind} and has the ${element.type} "${element.name}" in "${end}"; it connects two use cases`,
            ['relations', i, end],
          );
        }
      } else if (!fitsPair(r.kind, source.type, target.type)) {
        relationError(
          r.kind === 'association'
            ? 'association-not-actor-and-use-case'
            : 'generalization-of-different-types',
          r.kind === 'association'
            ? `associates "${source.name}" and "${target.name}"; it connects an actor and a use case`
            : `generalizes the ${source.type} "${source.name}" to the ${target.type} "${target.name}"`,
          ['relations', i],
        );
      }
    }

    if (isAcyclic(r.kind) && source && target && r.from !== r.to && !inCircle[r.kind].has(r.from)) {
      const back = wayBetween(next[r.kind], r.to, r.from);
      if (back) {
        const names = [r.from, ...back].map((id) => elements.get(id)!.name);
        report(
          `${r.kind}-cycle`,
          `Relations of the kind ${r.kind} run in a circle: ${names.join(' → ')}`,
          ['relations', i],
          r.id,
        );
        for (const id of elements.keys()) {
          if (
            wayBetween(next[r.kind], r.from, id) !== undefined &&
            wayBetween(next[r.kind], id, r.from) !== undefined
          ) {
            inCircle[r.kind].add(id);
          }
        }
      }
    }

    // An association has no direction.
    const ends = r.kind === 'association' && r.to < r.from ? [r.to, r.from] : [r.from, r.to];
    const key = JSON.stringify([r.kind, ...ends]);
    if (between.has(key)) {
      report(
        'duplicate-relation',
        `The relation "${r.id}" has the same kind and elements as another one`,
        ['relations', i],
        r.id,
      );
    }
    between.add(key);
  });

  const related = new Set(diagram.relations.flatMap(({ from, to }) => [from, to]));
  const names = new Set<string>();
  diagram.elements.forEach((e, i) => {
    if (e.parent !== undefined) checkParent(e, e.parent, i);
    if (e.type !== 'system' && !related.has(e.id)) {
      report(
        `unused-${e.type}`,
        `The ${words(e)} "${e.name}" has no relation`,
        ['elements', i],
        e.id,
      );
    }
    const key = JSON.stringify([e.parent ?? null, e.type, e.name]);
    if (names.has(key)) {
      report(
        'duplicate-element-name',
        `More than one ${words(e)} with the same parent is named "${e.name}"`,
        ['elements', i, 'name'],
        e.id,
      );
    }
    names.add(key);
  });

  function checkParent(e: UseCaseElement, id: string, i: number): void {
    const parent = elements.get(id);
    const at: DocumentPath = ['elements', i, 'parent'];
    const subject = `The ${words(e)} "${e.name}" lies in`;
    if (!parent) {
      report('unknown-parent', `${subject} the unknown element "${id}"`, at, e.id);
      return;
    }
    const where = `${subject} the ${words(parent)} "${parent.name}"`;
    if (parent.type !== 'system') {
      report('parent-not-system', `${where}, which is no system`, at, e.id);
    }
    if (!mayLieIn(e.type, 'system')) {
      report('only-use-case-in-system', `${where}; only a use case has a parent`, at, e.id);
    }
  }

  findings.push(...annotationFindings(diagram, useCaseDiagramAnnotations.targets(diagram)));
  return findings;
}

/** The type of an element as it is written in a sentence. */
const words = ({ type }: UseCaseElement): string => (type === 'use-case' ? 'use case' : type);
