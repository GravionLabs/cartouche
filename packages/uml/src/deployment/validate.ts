import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { deploymentDiagramAnnotations } from './annotations';
import type { DeploymentDiagram, DeploymentElement } from './model';
import { fitsRelationEnd, mayLieIn } from './rules';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const DEPLOYMENT_FINDING_SEVERITY = {
  'unknown-element': 'error',
  'unknown-parent': 'error',
  'parent-cycle': 'error',
  'artifact-parent': 'error',
  'communication-path-with-artifact': 'error',
  'depends-on-node': 'error',
  'self-relation': 'error',
  'duplicate-element-name': 'warning',
  'duplicate-relation': 'warning',
} as const satisfies Record<string, Severity>;

export type DeploymentFindingCode = keyof typeof DEPLOYMENT_FINDING_SEVERITY;

export interface DeploymentFinding extends Finding<DeploymentFindingCode | AnnotationFindingCode> {
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a deployment diagram that can be read; docs/specs/deployment-diagram-format.md
 * lists the rules. Relations come first, then elements, then notes and frames.
 */
export function validateDeploymentDiagram(
  diagram: DeploymentDiagram,
): readonly DeploymentFinding[] {
  const elements = new Map(diagram.elements.map((e) => [e.id, e]));
  const findings: DeploymentFinding[] = [];
  const report = (
    code: DeploymentFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity: DEPLOYMENT_FINDING_SEVERITY[code], code, message, path, elementId });
  };

  /** The kinds and ends of the relations seen so far. */
  const between = new Set<string>();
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
      } else if (!fitsRelationEnd(r.kind, element.type)) {
        report(
          r.kind === 'depends-on' ? 'depends-on-node' : 'communication-path-with-artifact',
          `The ${r.kind} "${r.id}" has the ${element.type} "${element.name}" in "${end}"; it connects ${r.kind === 'depends-on' ? 'artifacts' : 'nodes'}`,
          ['relations', i, end],
          r.id,
        );
      }
    }
    if (r.from === r.to) {
      report(
        'self-relation',
        `The relation "${r.id}" leads from an element to itself`,
        ['relations', i],
        r.id,
      );
    }
    // A communication path has no direction, so its ends count in either order.
    const ends = r.kind === 'communication-path' ? [r.from, r.to].sort() : [r.from, r.to];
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

  const cycles = firstOfCycles(diagram.elements, elements);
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
      } else if (!mayLieIn(e.type, parent.type)) {
        report(
          'artifact-parent',
          `The ${e.type} "${e.name}" lies in the ${parent.type} "${parent.name}"`,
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
    const key = JSON.stringify([e.parent ?? null, e.name]);
    if (names.has(key)) {
      report(
        'duplicate-element-name',
        `More than one element with the same parent is named "${e.name}"`,
        ['elements', i, 'name'],
        e.id,
      );
    }
    names.add(key);
  });

  findings.push(...annotationFindings(diagram, deploymentDiagramAnnotations.targets(diagram)));
  return findings;
}

/**
 * Each circle of parents, by its element that comes first in the diagram, as the names along it from
 * that element back to it.
 */
function firstOfCycles(
  list: readonly DeploymentElement[],
  elements: ReadonlyMap<string, DeploymentElement>,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  const done = new Set<string>();
  const order = new Map(list.map((e, i) => [e.id, i]));
  for (const start of list) {
    const way = new Set<DeploymentElement>();
    let at: DeploymentElement | undefined = start;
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
