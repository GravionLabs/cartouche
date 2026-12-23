import type { Rect } from '@gravionlabs/cartouche-format';
import { layoutClassDiagram } from './layout';
import type { ClassDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * class or package: the selected classes, and those of a selected package, with the packages around
 * them and the relations between them. Classes and packages have the places and sizes they are drawn
 * with. The description is left out, as it speaks of the whole diagram.
 */
export function classDiagramPart(
  diagram: ClassDiagram,
  ids: readonly string[],
): ClassDiagram | undefined {
  const selected = new Set(ids);
  const classes = diagram.classes.filter(
    (c) => selected.has(c.id) || (c.package !== undefined && selected.has(c.package)),
  );
  const around = new Set(classes.map((c) => c.package));
  const packages = diagram.packages.filter((p) => selected.has(p.id) || around.has(p.id));
  if (classes.length === 0 && packages.length === 0) return undefined;

  const { elements } = layoutClassDiagram(diagram);
  const drawn = (id: string): Rect => elements.get(id)!;
  const kept = new Set(classes.map((c) => c.id));
  const { description: _, ...rest } = diagram;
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
    relations: diagram.relations.filter((r) => kept.has(r.from) && kept.has(r.to)),
  };
}
