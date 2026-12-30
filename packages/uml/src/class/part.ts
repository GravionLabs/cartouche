import {
  ancestorsOf,
  type Annotation,
  type DiagramLayout,
  nestingOf,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { layoutClassDiagram } from './layout';
import type { ClassDiagram } from './model';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * class or package: the selected classes, and the packages and classes inside a selected package,
 * with the packages around them and the relations between them. Classes and packages have the places and sizes they are drawn
 * with. So do the notes that lead to one of them; a frame is drawn around those of its elements that
 * are in the part. The description is left out, as it speaks of the whole diagram.
 */
export function classDiagramPart(
  diagram: ClassDiagram,
  ids: readonly string[],
): ClassDiagram | undefined {
  const selected = new Set(ids);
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
  if (classes.length === 0 && packages.length === 0) return undefined;

  const layout = layoutClassDiagram(diagram);
  const { elements } = layout;
  const drawn = (id: string): Rect => elements.get(id)!;
  const kept = new Set(classes.map((c) => c.id));
  const relations = diagram.relations.filter((r) => kept.has(r.from) && kept.has(r.to));
  const inPart = new Set([...packages, ...classes, ...relations].map(({ id }) => id));
  const annotations = annotationsOf(diagram.annotations ?? [], inPart, layout);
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

/** The notes and frames of the elements `ids`, the notes where they are drawn. */
function annotationsOf(
  annotations: readonly Annotation[],
  ids: ReadonlySet<string>,
  { elements }: DiagramLayout,
): readonly Annotation[] {
  return annotations.flatMap((annotation): Annotation[] => {
    if (annotation.type === 'note') {
      if (annotation.to === undefined || !ids.has(annotation.to)) return [];
      const { x, y } = elements.get(annotation.id)!;
      return [{ ...annotation, position: { x, y } }];
    }
    const around = annotation.around.filter((id) => ids.has(id));
    return around.length > 0 ? [{ ...annotation, around }] : [];
  });
}
