// What the canvas draws of an entity-relationship diagram besides the cards.
import {
  drawErRelationships,
  type ErDiagram,
  type ErDiagramLayout,
  oneLine,
} from '@gravionlabs/cartouche-er';
import type { CanvasConnection } from '../../canvas/canvas-model';
import { CARDINALITY_TEXTS } from './cardinality-texts';

/** The relationships as the SVG draws them: the same lines, signs and texts in the same places. */
export function relationshipConnections(
  diagram: ErDiagram,
  layout: ErDiagramLayout,
): readonly CanvasConnection[] {
  const { relationships, texts } = drawErRelationships(diagram, layout);
  const names = new Map(diagram.entities.map((e) => [e.id, e.name]));
  return relationships.map(({ relationship, points }) => {
    const { id, from, to, cardinality, identifying, label } = relationship;
    return {
      id,
      sourceId: from,
      targetId: to,
      path: points,
      // The loop of an entity to itself has none (ADR 1011).
      bends: from === to ? undefined : (relationship.bends ?? []),
      dashed: !identifying,
      startMarker: `${cardinality.from}-start`,
      endMarker: `${cardinality.to}-end`,
      label: [
        `${identifying ? 'Identifying relationship' : 'Relationship'} from ` +
          `${names.get(from)} (${CARDINALITY_TEXTS[cardinality.from]}) to ` +
          `${names.get(to)} (${CARDINALITY_TEXTS[cardinality.to]})`,
        label && oneLine(label),
      ]
        .filter(Boolean)
        .join(', '),
      texts: texts
        .filter((text) => text.relationshipId === id)
        .map(({ text, x, y, box }) => ({
          key: 'label',
          text,
          position: { x, y },
          size: { width: box.width, height: box.height },
        })),
    };
  });
}
