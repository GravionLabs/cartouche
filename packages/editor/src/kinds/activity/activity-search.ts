import { type ActivityDiagram, flowText } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/** Actions and decisions by name, and flows between known nodes by their guard. */
export function searchableActivityElements(diagram: ActivityDiagram): readonly SearchableElement[] {
  const nodes = new Set(diagram.nodes.map(({ id }) => id));
  return [
    ...diagram.nodes.flatMap(({ id, name }) => (name ? [{ id, texts: [name] }] : [])),
    ...diagram.flows.flatMap((flow) => {
      const { id, from, to } = flow;
      const text = flowText(flow);
      return text && nodes.has(from) && nodes.has(to) ? [{ id, texts: [text] }] : [];
    }),
  ];
}
