import {
  type AnnotationFindingCode,
  annotationFindings,
  type DocumentPath,
  type Finding,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { mindMapAnnotations } from './annotations';
import type { MindMap, MindMapNode } from './model';

/** The severity of each code; docs/guide/lint-rules.md lists them. */
export const MINDMAP_FINDING_SEVERITY = {
  'empty-text': 'warning',
  'duplicate-sibling-text': 'warning',
} as const satisfies Record<string, Severity>;

export type MindMapFindingCode = keyof typeof MINDMAP_FINDING_SEVERITY;

export interface MindMapFinding extends Finding<MindMapFindingCode | AnnotationFindingCode> {
  /** The id of the node, note or frame the finding is about. */
  readonly elementId: string;
  /** The value in the document the finding is about. */
  readonly path: DocumentPath;
}

/**
 * The mistakes of a mind map that can be read; docs/specs/mindmap-format.md lists the rules. The
 * findings are in the order of the file.
 */
export function validateMindMap(mindMap: MindMap): readonly MindMapFinding[] {
  const findings: MindMapFinding[] = [];
  const report = (code: MindMapFindingCode, message: string, id: string, at: DocumentPath) => {
    findings.push({
      severity: MINDMAP_FINDING_SEVERITY[code],
      code,
      message,
      elementId: id,
      path: [...at, 'text'],
    });
  };

  const visit = ({ id, text, children }: MindMapNode, at: DocumentPath) => {
    if (isBlank(text)) report('empty-text', `The node "${id}" has an empty text`, id, at);
    const texts = new Set<string>();
    children.forEach((child, i) => {
      const path = [...at, 'children', i];
      // Blank texts are reported as empty only, not as the same as each other.
      if (!isBlank(child.text) && texts.has(child.text)) {
        const message = `More than one child of the node "${id}" has the text "${child.text}"`;
        report('duplicate-sibling-text', message, child.id, path);
      }
      texts.add(child.text);
      visit(child, path);
    });
  };
  visit(mindMap.root, ['root']);

  findings.push(...annotationFindings(mindMap, mindMapAnnotations.targets(mindMap)));
  return findings;
}

/** The reader refuses an empty text; one of white space only shows nothing either. */
const isBlank = (text: string): boolean => text.trim() === '';
