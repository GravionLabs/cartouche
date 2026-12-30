import { framedIds, partAnnotations } from '@gravionlabs/cartouche-format';
import { erDiagramAnnotations } from './annotations';
import { layoutErDiagram } from './layout';
import type { ErDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * of it: the selected entities where they are drawn and the relationships between them. Notes
 * and frames go with the selected entities, see {@link partAnnotations}. The description is left
 * out, as it speaks of the whole diagram.
 */
export function erDiagramPart(diagram: ErDiagram, ids: readonly string[]): ErDiagram | undefined {
  const selected = new Set(framedIds(erDiagramAnnotations, diagram, ids));
  const entities = diagram.entities.filter((e) => selected.has(e.id));

  const { elements } = layoutErDiagram(diagram);
  const kept = new Set(entities.map((e) => e.id));
  const relationships = diagram.relationships.filter((r) => kept.has(r.from) && kept.has(r.to));
  const annotations = partAnnotations(erDiagramAnnotations, diagram, {
    selected: ids,
    taken: [...kept, ...relationships.map(({ id }) => id)],
    places: elements,
  });
  if (entities.length === 0 && annotations.length === 0) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return {
    ...rest,
    entities: entities.map((e) => {
      const { x, y } = elements.get(e.id)!;
      return { ...e, position: { x, y } };
    }),
    relationships,
    ...(annotations.length > 0 && { annotations }),
  };
}
