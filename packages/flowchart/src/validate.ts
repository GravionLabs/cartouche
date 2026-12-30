import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  parentCyclesOf,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { flowchartAnnotations } from './annotations';
import type { Flowchart, FlowchartLine } from './model';
import { holdsNodes, linesIntoOwnGroup } from './rules';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const FLOWCHART_FINDING_SEVERITY = {
  'unknown-node': 'error',
  'line-into-own-group': 'error',
  'unknown-parent': 'error',
  'parent-not-group': 'error',
  'parent-cycle': 'error',
  'duplicate-line': 'warning',
  'node-without-text': 'warning',
  'empty-group': 'warning',
  'decision-without-choice': 'warning',
} as const satisfies Record<string, Severity>;

export type FlowchartFindingCode = keyof typeof FLOWCHART_FINDING_SEVERITY;

export interface FlowchartFinding extends Finding<FlowchartFindingCode | AnnotationFindingCode> {
  /** The id of the line, node, note or frame the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a flowchart that can be read; docs/specs/flowchart-format.md lists the rules.
 * Lines come first, then nodes.
 */
export function validateFlowchart(flowchart: Flowchart): readonly FlowchartFinding[] {
  const nodes = new Map(flowchart.nodes.map((n) => [n.id, n]));
  const findings: FlowchartFinding[] = [];
  const report = (
    code: FlowchartFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity: FLOWCHART_FINDING_SEVERITY[code], code, message, path, elementId });
  };

  const intoOwnGroup = new Set(linesIntoOwnGroup(flowchart.nodes, flowchart.lines));
  const drawn = new Set<string>();
  flowchart.lines.forEach((line, i) => {
    for (const end of ['from', 'to'] as const) {
      if (!nodes.has(line[end])) {
        report(
          'unknown-node',
          `The line "${line.id}" refers to the unknown node "${line[end]}" in "${end}"`,
          ['lines', i, end],
          line.id,
        );
      }
    }
    if (intoOwnGroup.has(line)) {
      report(
        'line-into-own-group',
        `The line "${line.id}" joins a group with something inside it`,
        ['lines', i],
        line.id,
      );
    }
    const { from, to, text, arrow } = line;
    const key = (...parts: string[]) => JSON.stringify([text ?? '', ...parts]);
    // One that points both ways or neither looks the same the other way round.
    if (drawn.has(key(from, to)) || (arrow && drawn.has(key(to, from, arrow)))) {
      report('duplicate-line', `The line "${line.id}" is drawn twice`, ['lines', i], line.id);
    }
    drawn.add(key(from, to));
    if (arrow) drawn.add(key(from, to, arrow));
  });

  const holding = new Set(flowchart.nodes.map(({ parent }) => parent));
  const cycles = parentCyclesOf(flowchart.nodes.map((n) => ({ ...n, name: n.text })));
  flowchart.nodes.forEach((node, i) => {
    const what = `The ${node.type} "${node.text}"`;
    if (node.parent !== undefined) {
      const parent = nodes.get(node.parent);
      if (!parent) {
        report(
          'unknown-parent',
          `${what} lies in the unknown group "${node.parent}"`,
          ['nodes', i, 'parent'],
          node.id,
        );
      } else if (!holdsNodes(parent.type)) {
        report(
          'parent-not-group',
          `${what} lies in the node "${parent.text}", which is no group`,
          ['nodes', i, 'parent'],
          node.id,
        );
      }
    }
    const cycle = cycles.get(node.id);
    if (cycle) {
      report(
        'parent-cycle',
        `Nodes lie in each other in a circle: ${cycle.join(' → ')}`,
        ['nodes', i, 'parent'],
        node.id,
      );
    }
    if (node.text.trim() === '') {
      report(
        'node-without-text',
        `The ${node.type} "${node.id}" has no text`,
        ['nodes', i, 'text'],
        node.id,
      );
    }
    if (holdsNodes(node.type) && !holding.has(node.id)) {
      report('empty-group', `${what} holds nothing`, ['nodes', i], node.id);
    }
    if (node.shape === 'decision' && waysOut(flowchart.lines, node.id) < 2) {
      report(
        'decision-without-choice',
        `The decision "${node.text}" has fewer than two ways out`,
        ['nodes', i],
        node.id,
      );
    }
  });

  findings.push(...annotationFindings(flowchart, flowchartAnnotations.targets(flowchart)));
  return findings;
}

/** The lines that lead away from a node: those from it, and those to it that point both ways. */
const waysOut = (lines: readonly FlowchartLine[], id: string): number =>
  lines.filter((l) => l.from === id || (l.to === id && l.arrow === 'both')).length;
