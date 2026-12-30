import { text, mermaidAnnotations } from '@gravionlabs/cartouche-drawing/mermaid';
import { mindMapNameOf } from './annotations';
import type { MindMap, MindMapNode } from './model';

/**
 * The mind map as a Mermaid `mindmap`: the root and all branches in their order, named `n0`, `n1`, …
 * in the text. docs/specs/mindmap-format.md says what this text leaves out.
 */
export function renderMindMapMermaid(mindMap: MindMap): string {
  const lines = ['mindmap'];
  let count = 0;
  // The indentation alone says where a node belongs.
  const write = ({ text: what, children }: MindMapNode, indent: string): void => {
    lines.push(`${indent}n${count++}["${label(what)}"]`);
    for (const child of children) write(child, `${indent}  `);
  };
  write(mindMap.root, '  ');
  lines.push(...mermaidAnnotations(mindMap.annotations, mindMapNameOf(mindMap)));
  return `${lines.join('\n')}\n`;
}

/**
 * The text of a node, on one line. Mermaid refuses an empty label, so a text of only spaces is one
 * that does not break, and takes a list at the start of a label as Markdown that it cannot draw.
 */
function label(value: string): string {
  return (text(value.trim()) || '#160;')
    .replace(/^([-+])/, (sign) => `#${sign.charCodeAt(0)};`)
    .replace(/^(\d+)\./, '$1#46;');
}
