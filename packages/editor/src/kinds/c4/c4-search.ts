import type { C4Diagram } from '@gravionlabs/cartouche-c4';
import type { SearchableElement } from '../../documents/editor-kind';

const given = (texts: readonly (string | undefined)[]) =>
  texts.filter((text) => text !== undefined);

/**
 * Elements by name, technology and description, and relations between known elements by their text
 * and technology.
 */
export function searchableC4Elements(diagram: C4Diagram): readonly SearchableElement[] {
  const elements = new Set(diagram.elements.map(({ id }) => id));
  return [
    ...diagram.elements.map(({ id, name, technology, description }) => ({
      id,
      texts: given([name, technology, description]),
    })),
    ...diagram.relations.flatMap(({ id, from, to, text, technology }) => {
      const texts = given([text, technology]);
      return texts.length && elements.has(from) && elements.has(to) ? [{ id, texts }] : [];
    }),
  ];
}
