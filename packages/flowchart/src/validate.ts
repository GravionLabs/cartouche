import { type DocumentPath, type Finding, parentCyclesOf } from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine } from './model';
import { holdsNodes, linesIntoOwnGroup } from './rules';

export type FlowchartFindingCode =
  | 'unknown-node'
  | 'line-into-own-group'
  | 'unknown-parent'
  | 'parent-not-group'
  | 'parent-cycle'
  | 'duplicate-line'
  | 'node-without-text'
  | 'empty-group'
  | 'decision-without-choice';

export interface FlowchartFinding extends Finding<FlowchartFindingCode> {
  /** The id of the line or node the finding is about. */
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
    severity: 'error' | 'warning',
    code: FlowchartFindingCode,
    message: string,
    path: DocumentPath,
    elementId: string,
  ) => {
    findings.push({ severity, code, message, path, elementId });
  };

  const intoOwnGroup = new Set(linesIntoOwnGroup(flowchart.nodes, flowchart.lines));
  const drawn = new Set<string>();
  flowchart.lines.forEach((line, i) => {
    for (const end of ['from', 'to'] as const) {
      if (!nodes.has(line[end])) {
        report(
          'error',
          'unknown-node',
          `The line "${line.id}" refers to the unknown node "${line[end]}" in "${end}"`,
          ['lines', i, end],
          line.id,
        );
      }
    }
    if (intoOwnGroup.has(line)) {
      report(
        'error',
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
      report(
        'warning',
        'duplicate-line',
        `The line "${line.id}" is drawn twice`,
        ['lines', i],
        line.id,
      );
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
          'error',
          'unknown-parent',
          `${what} lies in the unknown group "${node.parent}"`,
          ['nodes', i, 'parent'],
          node.id,
        );
      } else if (!holdsNodes(parent.type)) {
        report(
          'error',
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
        'error',
        'parent-cycle',
        `Nodes lie in each other in a circle: ${cycle.join(' → ')}`,
        ['nodes', i, 'parent'],
        node.id,
      );
    }
    if (node.text.trim() === '') {
      report(
        'warning',
        'node-without-text',
        `The ${node.type} "${node.id}" has no text`,
        ['nodes', i, 'text'],
        node.id,
      );
    }
    if (holdsNodes(node.type) && !holding.has(node.id)) {
      report('warning', 'empty-group', `${what} holds nothing`, ['nodes', i], node.id);
    }
    if (node.shape === 'decision' && waysOut(flowchart.lines, node.id) < 2) {
      report(
        'warning',
        'decision-without-choice',
        `The decision "${node.text}" has fewer than two ways out`,
        ['nodes', i],
        node.id,
      );
    }
  });

  return findings;
}

/** The lines that lead away from a node: those from it, and those to it that point both ways. */
const waysOut = (lines: readonly FlowchartLine[], id: string): number =>
  lines.filter((l) => l.from === id || (l.to === id && l.arrow === 'both')).length;
