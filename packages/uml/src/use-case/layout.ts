import { annotateLinked, layoutNested } from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
  type DiagramLayout,
  type Point,
  type Rect,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { placeActors } from './actors';
import type { UseCaseDiagram } from './model';
import { drawUseCaseRelations } from './relations';
import { useCaseRoutes } from './routes';
import { useCaseSize } from './size';
import { inSystems } from './systems';
import { relationText } from './text';

/** Room between the frame of a system and the use cases inside it; below its heading too. */
export const SYSTEM_PADDING = 40;

export interface UseCaseDiagramLayout extends DiagramLayout {
  /**
   * The line of each relation by its id, from the outline of `from` to that of `to`. A relation from
   * or to an unknown element has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every element and relation. Given positions are kept, and a system encloses its use cases;
 * the same diagram gives the same layout, in whole pixels.
 *
 * Use cases and systems without a position are placed in layers, in the direction of the diagram,
 * which is to the right without one, and in its spacing. Actors without a position then stand outside
 * of all of them, before or behind, beside the use cases they take part in. Notes and frames come last
 * and move nothing.
 */
export function layoutUseCaseDiagram(diagram: UseCaseDiagram): UseCaseDiagramLayout {
  const direction = diagram.direction ?? 'left-right';
  const elements = inSystems(diagram.elements);
  const free = elements.filter((e) => e.type === 'actor' && !e.position);
  // With actors only there is nothing they could stand beside.
  const alone = elements.every((e) => e.type === 'actor');
  const first = alone ? elements : elements.filter((e) => e.type !== 'actor' || e.position);

  const texts = new Map(diagram.relations.map((r) => [r.id, relationText(r)]));
  const placed = layoutNested({
    elements: first,
    // What is included, extends or is special comes after the other.
    links: diagram.relations.map((r) =>
      r.kind === 'extend' || r.kind === 'generalization' ? { ...r, from: r.to, to: r.from } : r,
    ),
    direction,
    spacing: diagram.spacing,
    sizeOf: useCaseSize,
    labelOf: ({ id }) => texts.get(id)!,
    padding: SYSTEM_PADDING,
  });
  const rects = new Map(first.map(({ id }) => [id, placed.elements.get(id)!]));
  if (!alone && free.length > 0) {
    const actors = placeActors({
      actors: free,
      relations: diagram.relations,
      placed: rects,
      fixed: new Set(first.filter((e) => e.type === 'actor').map((e) => e.id)),
      useCases: new Set(first.filter((e) => e.type === 'use-case').map((e) => e.id)),
      direction,
      spacing: diagram.spacing,
    });
    for (const [id, rect] of actors) rects.set(id, rect);
  }

  const routes = useCaseRoutes(elements, diagram.relations, rects);
  // In the order of the diagram, whatever was placed first.
  const all = new Map<string, Rect>(elements.map(({ id }) => [id, rects.get(id)!]));
  for (const [id, points] of routes) all.set(id, around(points));
  const layout = { bounds: around([...all.values()].flatMap(corners)), elements: all, routes };
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The layout with the places of the notes and frames. */
function withAnnotations(
  layout: UseCaseDiagramLayout,
  diagram: UseCaseDiagram,
  annotations: readonly Annotation[],
): UseCaseDiagramLayout {
  const { relations, texts } = drawUseCaseRelations(diagram, layout);
  const holders = new Set(inSystems(diagram.elements).map(({ parent }) => parent));
  const byId = new Map(diagram.elements.map((element) => [element.id, element]));
  const annotated = annotateLinked(annotations, {
    elements: layout.elements,
    routes: new Map(relations.map(({ relation, points }) => [relation.id, points])),
    labels: texts.map(({ relationId, box }) => ({ linkId: relationId, box })),
    ids: diagram.elements.map(({ id }) => id),
    headingOf: (id) => (holders.has(id) ? useCaseSize(byId.get(id)!, true).height : undefined),
  });
  return { ...layout, bounds: unionRects([...annotated.elements.values()]), ...annotated };
}

const corners = ({ x, y, width, height }: Rect): Point[] => [
  { x, y },
  { x: x + width, y: y + height },
];

/** The smallest rectangle around all points; an empty one at the origin for none. */
function around(points: readonly Point[]): Rect {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
