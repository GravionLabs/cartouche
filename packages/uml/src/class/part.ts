import {
  ancestorsOf,
  framedIds,
  nestingOf,
  partAnnotations,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { classDiagramAnnotations } from './annotations';
import { layoutClassDiagram } from './layout';
import type { ClassDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name
 * nothing of it: the selected classes, and the packages and classes inside a selected package,
 * with the packages around them and the relations between them. Classes and packages have the places
 * and sizes they are drawn with. Notes and frames go with the selected elements, see
 * {@link partAnnotations}. The description is left out, as it speaks of the whole diagram.
 */
export function classDiagramPart(
  diagram: ClassDiagram,
  ids: readonly string[],
): ClassDiagram | undefined {
  const selected = new Set(framedIds(classDiagramAnnotations, diagram, ids));
  const nesting = nestingOf(diagram.packages);
  /** The package and those around it. */
  const outwards = (id: string) => [id, ...ancestorsOf(nesting, id)];
  const isSelected = (id: string) => outwards(id).some((at) => selected.has(at));
  const classes = diagram.classes.filter(
    (c) => selected.has(c.id) || (c.package !== undefined && isSelected(c.package)),
  );
  const around = new Set(
    [
      ...classes.flatMap((c) => c.package ?? []),
      ...diagram.packages.map((p) => p.id).filter(isSelected),
    ].flatMap(outwards),
  );
  const packages = diagram.packages.filter((p) => around.has(p.id));

  const { elements } = layoutClassDiagram(diagram);
  const drawn = (id: string): Rect => elements.get(id)!;
  const kept = new Set(classes.map((c) => c.id));
  const relations = diagram.relations.filter((r) => kept.has(r.from) && kept.has(r.to));
  const inside = packages.filter(({ id }) => isSelected(id));
  const annotations = partAnnotations(classDiagramAnnotations, diagram, {
    selected: ids,
    taken: [...inside, ...classes, ...relations].map(({ id }) => id),
    places: elements,
  });
  if (classes.length + packages.length + annotations.length === 0) return undefined;
  const { description: _, annotations: __, ...rest } = diagram;
  return {
    ...rest,
    packages: packages.map((p) => {
      const { x, y, width, height } = drawn(p.id);
      return { ...p, position: { x, y }, size: { width, height } };
    }),
    classes: classes.map((c) => {
      const { x, y } = drawn(c.id);
      return { ...c, position: { x, y } };
    }),
    relations,
    ...(annotations.length > 0 && { annotations }),
  };
}
