import { type ActivityDiagram, flowText } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * Nodes by name, description and the name of their lane, and flows between known nodes by their
 * guard.
 */
export function searchableActivityElements(diagram: ActivityDiagram): readonly SearchableElement[] {
  const nodes = new Set(diagram.nodes.map(({ id }) => id));
  const lanes = new Map(diagram.lanes?.map((lane) => [lane.id, lane.name]));
  return [
    ...diagram.nodes.flatMap(({ id, name, description, lane }) => {
      const inLane = lane === undefined ? undefined : lanes.get(lane);
      const texts = [name, description, inLane].filter((text) => text !== undefined);
      return texts.length > 0 ? [{ id, texts }] : [];
    }),
    ...diagram.flows.flatMap((flow) => {
      const { id, from, to } = flow;
      const text = flowText(flow);
      return text && nodes.has(from) && nodes.has(to) ? [{ id, texts: [text] }] : [];
    }),
  ];
}
