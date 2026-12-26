import { layoutErDiagram } from './layout';
import type { ErDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * entity: the selected entities where they are drawn and the relationships between them. The
 * description is left out, as it speaks of the whole diagram.
 */
export function erDiagramPart(diagram: ErDiagram, ids: readonly string[]): ErDiagram | undefined {
  const selected = new Set(ids);
  const entities = diagram.entities.filter((e) => selected.has(e.id));
  if (entities.length === 0) return undefined;

  const { elements } = layoutErDiagram(diagram);
  const kept = new Set(entities.map((e) => e.id));
  const { description: _, ...rest } = diagram;
  return {
    ...rest,
    entities: entities.map((e) => {
      const { x, y } = elements.get(e.id)!;
      return { ...e, position: { x, y } };
    }),
    relationships: diagram.relationships.filter((r) => kept.has(r.from) && kept.has(r.to)),
  };
}
