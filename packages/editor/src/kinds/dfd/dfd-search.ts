import type { DataFlowDiagram } from '@gravionlabs/cartouche-dfd';
import type { SearchableElement } from '../../documents/editor-kind';

const given = (texts: readonly (string | undefined)[]) =>
  texts.filter((text) => text !== undefined);

/**
 * Elements by name and description, and flows between known elements by their text and protocol.
 */
export function searchableDataFlowElements(diagram: DataFlowDiagram): readonly SearchableElement[] {
  const elements = new Set(diagram.elements.map(({ id }) => id));
  return [
    ...diagram.elements.map(({ id, name, description }) => ({
      id,
      texts: given([name, description]),
    })),
    ...diagram.flows.flatMap(({ id, from, to, text, protocol }) => {
      const texts = given([text, protocol]);
      return texts.length && elements.has(from) && elements.has(to) ? [{ id, texts }] : [];
    }),
  ];
}
