import {
  type Class,
  type ClassDiagram,
  classRelationStyle,
  drawClassRelations,
  layoutClassDiagram,
  nestingOf,
  outerPackagesFirst,
  type Relation,
} from '@gravionlabs/cartouche-uml';
import type { CanvasConnection, CanvasGroup, CanvasNode } from '../../canvas/canvas-model';
import { accentOf } from '../../canvas/accent';
import { RELATION_KIND_TEXTS } from './relation-kinds';

type Layout = ReturnType<typeof layoutClassDiagram>;

export interface ClassNode extends CanvasNode {
  readonly source: Class;
  readonly width: number;
  /** How high the card is drawn with its contents, for when they are left out. */
  readonly height: number;
  readonly accent: string;
}

export interface PackageGroup extends CanvasGroup {
  readonly name: string;
  /** Empty when it says nothing the name does not. */
  readonly layer: string;
}

/** What the label of a relation says about its direction; nothing without an arrowhead. */
function navigationText(
  { kind, from, to, navigable }: Relation,
  names: ReadonlyMap<string, string>,
): string | undefined {
  if (kind !== 'association' || !navigable) return undefined;
  if (navigable === 'both') return 'navigable both ways';
  return `navigable to ${names.get(navigable === 'to' ? to : from)}`;
}

/** The packages of the diagram as frames, outer ones first. */
export function packageGroups(diagram: ClassDiagram, layout: Layout): readonly PackageGroup[] {
  const { elements } = layout;
  const { parentOf } = nestingOf(diagram.packages);
  const names = new Map(diagram.packages.map((p) => [p.id, p.name]));
  return outerPackagesFirst(diagram).map((p) => {
    const { x, y, width, height } = elements.get(p.id)!;
    const parentId = parentOf.get(p.id);
    return {
      id: p.id,
      position: { x, y },
      size: { width, height },
      parentId,
      label: `Package ${p.name}${parentId === undefined ? '' : `, in package ${names.get(parentId)}`}`,
      name: p.name,
      layer: p.layer && p.layer.toLowerCase() !== p.name.toLowerCase() ? p.layer : '',
    };
  });
}

/** The classes of the diagram as cards. */
export function classNodes(diagram: ClassDiagram, layout: Layout): readonly ClassNode[] {
  const { elements } = layout;
  const { classes, packages } = diagram;
  const names = new Map(packages.map((p) => [p.id, p.name]));
  return classes.map((c) => {
    const { x, y, width, height } = elements.get(c.id)!;
    // The layout has no room for the 1 px line between two parts of a card, see class-canvas.css.
    const lines = [c.values, c.attributes, c.methods, c.notes].filter(
      (part) => part?.length,
    ).length;
    const within = c.package === undefined ? undefined : names.get(c.package);
    return {
      id: c.id,
      position: { x, y },
      parentId: within === undefined ? undefined : c.package,
      label: [
        `${c.abstract ? 'Abstract class' : 'Class'} ${c.name}`,
        c.stereotype,
        within === undefined ? undefined : `in package ${within}`,
      ]
        .filter(Boolean)
        .join(', '),
      source: c,
      width,
      height: height + lines,
      accent: accentOf(c.color),
    };
  });
}

/** The relations as the SVG draws them: the same lines, texts in the same places. */
export function relationConnections(
  diagram: ClassDiagram,
  layout: Layout,
): readonly CanvasConnection[] {
  const { relations, texts } = drawClassRelations(diagram, layout);
  const names = new Map(diagram.classes.map((c) => [c.id, c.name]));
  return relations.map(({ relation, points }) => {
    const { id, kind, from, to } = relation;
    const own = texts.filter((text) => text.relationId === id);
    const { start, end, dashed } = classRelationStyle(relation);
    const direction = navigationText(relation, names);
    return {
      id,
      sourceId: from,
      targetId: to,
      path: points,
      // The loop of a class to itself has none (ADR 1011).
      bends: from === to ? undefined : (relation.bends ?? []),
      dashed,
      startMarker: start,
      endMarker: end,
      label: [
        `${RELATION_KIND_TEXTS[kind].name} from ${names.get(from)} to ${names.get(to)}`,
        ...(direction ? [direction] : []),
        ...own.map((t) => (t.role === 'label' ? t.text : `${t.role} ${t.text}`)),
      ].join(', '),
      texts: own.map(({ role, text, box }) => ({
        key: role,
        text,
        position: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        size: { width: box.width, height: box.height },
      })),
    };
  });
}
