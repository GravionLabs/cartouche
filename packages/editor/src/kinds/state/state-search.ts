import { type StateDiagram, transitionText } from '@gravionlabs/cartouche-uml';
import type { SearchableElement } from '../../documents/editor-kind';

/**
 * States by name, description and what is done in them, and transitions between known states by their
 * label.
 */
export function searchableStateElements(diagram: StateDiagram): readonly SearchableElement[] {
  const states = new Set(diagram.states.map(({ id }) => id));
  return [
    ...diagram.states.flatMap(({ id, name, description, entry, do: during, exit }) => {
      const texts = [name, description, entry, during, exit].filter((text) => text !== undefined);
      return texts.length > 0 ? [{ id, texts }] : [];
    }),
    ...diagram.transitions.flatMap((transition) => {
      const { id, from, to } = transition;
      const text = transitionText(transition);
      return text && states.has(from) && states.has(to) ? [{ id, texts: [text] }] : [];
    }),
  ];
}
