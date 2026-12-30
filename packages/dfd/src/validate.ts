import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  parentCyclesOf,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { dataFlowDiagramAnnotations } from './annotations';
import type { DataFlowDiagram, DataFlowElementType } from './model';
import { hasProcess, holdsElements, mayFlow } from './rules';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const DATA_FLOW_FINDING_SEVERITY = {
  'unknown-element': 'error',
  'boundary-flow': 'error',
  'unknown-parent': 'error',
  'parent-not-boundary': 'error',
  'parent-cycle': 'error',
  'flow-without-process': 'warning',
  'duplicate-flow': 'warning',
  'process-without-incoming': 'warning',
  'process-without-outgoing': 'warning',
  'element-without-flow': 'warning',
} as const satisfies Record<string, Severity>;

export type DataFlowFindingCode = keyof typeof DATA_FLOW_FINDING_SEVERITY;

export interface DataFlowFinding extends Finding<DataFlowFindingCode | AnnotationFindingCode> {
  /** The id of the flow, element, note or frame the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

const NOUNS: Record<DataFlowElementType, string> = {
  external: 'external entity',
  process: 'process',
  store: 'store',
  boundary: 'boundary',
};

/**
 * The mistakes of a data flow diagram that can be read; docs/specs/data-flow-diagram-format.md
 * lists the rules. Flows come first, then elements.
 */
export function validateDataFlowDiagram(diagram: DataFlowDiagram): readonly DataFlowFinding[] {
  const elements = new Map(diagram.elements.map((e) => [e.id, e]));
  const findings: DataFlowFinding[] = [];
  const report = (
    code: DataFlowFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({
      severity: DATA_FLOW_FINDING_SEVERITY[code],
      code,
      message,
      path,
      elementId,
    });
  };

  const seen = new Set<string>();
  diagram.flows.forEach((f, i) => {
    for (const end of ['from', 'to'] as const) {
      const element = elements.get(f[end]);
      if (!element) {
        report(
          'unknown-element',
          `The flow "${f.id}" refers to the unknown element "${f[end]}" in "${end}"`,
          ['flows', i, end],
          f.id,
        );
      } else if (!mayFlow(element.type)) {
        report(
          'boundary-flow',
          `The flow "${f.id}" has the boundary "${element.name}" in "${end}"`,
          ['flows', i, end],
          f.id,
        );
      }
    }
    const from = elements.get(f.from);
    const to = elements.get(f.to);
    if (from && to && mayFlow(from.type) && mayFlow(to.type) && !hasProcess(from.type, to.type)) {
      report(
        'flow-without-process',
        `The flow "${f.id}" has no process at either end`,
        ['flows', i],
        f.id,
      );
    }
    const key = JSON.stringify([f.from, f.to, f.text ?? '']);
    if (seen.has(key)) {
      report(
        'duplicate-flow',
        `The flow "${f.id}" has the same ends and text as an earlier one`,
        ['flows', i],
        f.id,
      );
    }
    seen.add(key);
  });

  const sources = new Set(diagram.flows.map(({ from }) => from));
  const targets = new Set(diagram.flows.map(({ to }) => to));
  const cycles = parentCyclesOf(diagram.elements);
  diagram.elements.forEach((e, i) => {
    const noun = NOUNS[e.type];
    if (e.parent !== undefined) {
      const parent = elements.get(e.parent);
      if (!parent) {
        report(
          'unknown-parent',
          `The ${noun} "${e.name}" lies in the unknown element "${e.parent}"`,
          ['elements', i, 'parent'],
          e.id,
        );
      } else if (!holdsElements(parent.type)) {
        report(
          'parent-not-boundary',
          `The ${noun} "${e.name}" lies in the ${NOUNS[parent.type]} "${parent.name}", which is no boundary`,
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
    if (e.type === 'process') {
      if (!targets.has(e.id)) {
        report(
          'process-without-incoming',
          `The process "${e.name}" has no incoming flow`,
          ['elements', i],
          e.id,
        );
      }
      if (!sources.has(e.id)) {
        report(
          'process-without-outgoing',
          `The process "${e.name}" has no outgoing flow`,
          ['elements', i],
          e.id,
        );
      }
    } else if (mayFlow(e.type) && !sources.has(e.id) && !targets.has(e.id)) {
      report('element-without-flow', `The ${noun} "${e.name}" has no flow`, ['elements', i], e.id);
    }
  });

  findings.push(...annotationFindings(diagram, dataFlowDiagramAnnotations.targets(diagram)));
  return findings;
}
