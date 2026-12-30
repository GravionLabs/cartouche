import { accentColor, THEMES } from '@gravionlabs/cartouche-drawing';
import { comment, frame, text, plantUmlAnnotations } from '@gravionlabs/cartouche-drawing/plantuml';
import { mindMapNameOf } from './annotations';
import type { MindMap, MindMapNode } from './model';

/**
 * The mind map as a PlantUML mind map: the root and all branches in their order, with one more `*`
 * per level. A node has the color the file sets on it or on its nearest ancestor, as a background.
 * docs/specs/mindmap-format.md says what this text leaves out.
 */
export function renderMindMapPlantUml(mindMap: MindMap): string {
  const { name, description, root } = mindMap;
  const lines = description ? [comment(`description: ${description}`)] : [];
  const write = (node: MindMapNode, stars: string, inherited: MindMapNode['color']): void => {
    const color = node.color ?? inherited;
    // A palette color is the same in every theme.
    const fill = color ? `[${accentColor(color, THEMES.light)}]` : '';
    lines.push(`${stars}${fill} ${text(node.text)}`);
    for (const child of node.children) write(child, `${stars}*`, color);
  };
  write(root, '*', undefined);
  lines.push(...plantUmlAnnotations(mindMap.annotations, mindMapNameOf(mindMap)));
  return frame(name, lines, 'mindmap');
}
