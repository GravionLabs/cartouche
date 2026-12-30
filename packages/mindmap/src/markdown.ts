import { annotationSection, escape, paragraph } from '@gravionlabs/cartouche-drawing/markdown';
import type { MindMap, MindMapNode } from './model';

/**
 * A documentation page of the mind map: its name, its description and the tree as a nested list with
 * the root at the top. It has no picture.
 */
export function renderMindMapMarkdown({ name, description, root, annotations }: MindMap): string {
  const blocks = [`# ${escape(name)}`];
  if (description) blocks.push(paragraph(description));

  const items = (node: MindMapNode, indent: string): string[] => [
    `${indent}- ${item(node.text)}`,
    ...node.children.flatMap((child) => items(child, `${indent}  `)),
  ];
  blocks.push(items(root, '').join('\n'));

  const topics = (node: MindMapNode): (readonly [string, string])[] => [
    [node.id, node.text],
    ...node.children.flatMap(topics),
  ];
  blocks.push(...annotationSection(annotations, new Map(topics(root))));
  return `${blocks.join('\n\n')}\n`;
}

/**
 * The text of a node, on one line, which starts nothing within its item. An item without any text
 * would turn the line above it into a heading, so a text of only spaces is a space that stays.
 */
function item(value: string): string {
  // `paragraph` also keeps a text from starting a list, a rule or a heading.
  return paragraph(value.replace(/\s+/g, ' ')) || '&#160;';
}
