// What the gestures on the canvas do to an entity-relationship diagram; each is one call of
// `DocumentStore.apply`.
import {
  addAttribute,
  addEntity,
  addRelationship,
  type Attribute,
  type Cardinalities,
  changeAttribute,
  changeEntity,
  changeRelationship,
  type ErDiagram,
  layoutErDiagram,
  moveBendsAlong,
  moveEntity,
  oneLine,
  parseAttributeLine,
  removeAttribute,
  removeEntity,
  removeRelationship,
  setDirection as storeDirection,
  setSpacing as storeSpacing,
} from '@gravionlabs/cartouche-er';
import {
  type Direction,
  type Point,
  placesBeside,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
import type { CanvasBends, CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import { nextPlaces } from '../next-place';

/**
 * Stores where entities were moved to. The automatic layout would arrange the rest anew around what
 * has a position, so the first move also stores where everything else is. The bends of a relationship
 * move along when both its ends do.
 */
export function moveElements(diagram: ErDiagram, moves: readonly CanvasMove[]): ErDiagram {
  const { elements } = layoutErDiagram(diagram);
  const moved = moves.filter(({ id, position }) => {
    const rect = elements.get(id);
    return (
      diagram.entities.some((e) => e.id === id) &&
      rect &&
      (Math.round(position.x) !== rect.x || Math.round(position.y) !== rect.y)
    );
  });
  if (moved.length === 0) return diagram;
  const next = moved.reduce(
    (result, { id, position }) => moveEntity(result, id, position),
    pinned(diagram, elements),
  );
  // Once for all that moved, as only then both ends of a relationship show how far they went.
  return moveBendsAlong(diagram, next);
}

/** The diagram with the position each entity is drawn at. */
function pinned(diagram: ErDiagram, elements: ReturnType<typeof layoutErDiagram>['elements']) {
  return diagram.entities.reduce((next, { id, position }) => {
    if (position) return next;
    const { x, y } = elements.get(id)!;
    return moveEntity(next, id, { x, y });
  }, diagram);
}

/** Removes the relationships, and the entities with their relationships. */
export function removeElements(diagram: ErDiagram, ids: readonly string[]): ErDiagram {
  return ids.reduce((next, id) => removeRelationship(removeEntity(next, id), id), diagram);
}

/** A relationship from the source to the target of a drawn line. */
export function relate(
  diagram: ErDiagram,
  { sourceId, targetId }: CanvasLink,
  cardinality: Cardinalities,
): { diagram: ErDiagram; id?: string } {
  const next = addRelationship(diagram, {
    from: sourceId,
    to: targetId,
    cardinality,
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.relationships.at(-1)?.id };
}

/** A relationship whose end was dragged to another entity. */
export function moveRelationshipEnd(
  diagram: ErDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ErDiagram {
  return changeRelationship(diagram, id, { from: sourceId, to: targetId });
}

/** The relationship with these bends. The first one also stores where the entities are drawn. */
export function changeBends(diagram: ErDiagram, { id, bends }: CanvasBends): ErDiagram {
  const relationship = diagram.relationships.find((r) => r.id === id);
  if (!relationship || relationship.from === relationship.to) return diagram;
  const first = bends.length > 0 && !relationship.bends?.length;
  const placed = first ? pinned(diagram, layoutErDiagram(diagram).elements) : diagram;
  return changeRelationship(placed, id, { bends });
}

/** A first entity, or another one, with a name no entity has. */
export function addNewEntity(diagram: ErDiagram): {
  diagram: ErDiagram;
  id?: string;
} {
  const names = new Set(diagram.entities.map((e) => e.name));
  let name = 'Entity';
  for (let n = 2; names.has(name); n++) name = `Entity${n}`;
  const next = addEntity(diagram, { name });
  return { diagram: next, id: next.entities.at(-1)?.id };
}

/**
 * A new entity beside another one: to the right, else below, left or above, where it covers nothing.
 * Like a move, it first stores where everything is, so that nothing else is arranged anew.
 */
export function addEntityBeside(
  diagram: ErDiagram,
  beside: string,
): { diagram: ErDiagram; id?: string } {
  const { elements } = layoutErDiagram(diagram);
  if (!diagram.entities.some((e) => e.id === beside)) return { diagram };
  const { diagram: added, id } = addNewEntity(pinned(diagram, elements));
  const [place] = placesBeside(
    elements.get(beside)!,
    layoutErDiagram(added).elements.get(id!)!,
    diagram.entities.map((e) => elements.get(e.id)!),
  );
  return { diagram: moveEntity(added, id!, { x: place!.x, y: place!.y }), id };
}

/**
 * A new entity with its middle at a point: on the grid with a `gap`, and moved on from where it
 * would cover another one. Like a move, it first stores where everything is.
 */
export function addNewEntityAt(
  diagram: ErDiagram,
  { at, gap }: { readonly at: Point; readonly gap?: number },
): { diagram: ErDiagram; id?: string } {
  const { elements } = layoutErDiagram(diagram);
  const others = diagram.entities.map((e) => elements.get(e.id)!);
  const { diagram: added, id } = addNewEntity(pinned(diagram, elements));
  return { diagram: centeredAt(added, id!, { at, gap, others }), id };
}

/**
 * A new entity where a line was let go, with a relationship of these cardinalities to it: its
 * middle there, on the grid with a `gap`, and moved on from where it would cover another one. Like
 * a move, it first stores where everything is. Nothing changes when the relationship cannot be made.
 */
export function addEntityAt(
  diagram: ErDiagram,
  {
    sourceId,
    at,
    cardinality,
    gap,
  }: {
    readonly sourceId: string;
    readonly at: Point;
    readonly cardinality: Cardinalities;
    readonly gap?: number;
  },
): { diagram: ErDiagram; id?: string } {
  const { elements } = layoutErDiagram(diagram);
  const others = diagram.entities.map((e) => elements.get(e.id)!);
  const { diagram: added, id } = addNewEntity(pinned(diagram, elements));
  const related = relate(added, { sourceId, targetId: id! }, cardinality);
  if (related.id === undefined) return { diagram };
  return { diagram: centeredAt(related.diagram, id!, { at, gap, others }), id };
}

/** Moves the new entity to have its middle at the point, clear of the others, see `nextPlaces`. */
function centeredAt(
  diagram: ErDiagram,
  id: string,
  {
    at,
    gap,
    others,
  }: {
    readonly at: Point;
    readonly gap?: number;
    /** Where the other entities are drawn. */
    readonly others: readonly Rect[];
  },
): ErDiagram {
  const [place] = nextPlaces(
    layoutErDiagram(diagram).elements.get(id)!,
    at,
    others,
    undefined,
    gap,
  );
  return moveEntity(diagram, id, place!);
}

/** Nothing changes for an empty name. */
export function renameEntity(diagram: ErDiagram, id: string, name: string): ErDiagram {
  return changeEntity(diagram, id, { name: name.trim() });
}

const FLAGS = ['key', 'foreign', 'unique', 'optional'] as const;

/** An attribute as the line it is typed as, see `parseAttributeLine`. */
export function attributeLine(attribute: Attribute): string {
  const { name, type } = attribute;
  const typed = type ? `${oneLine(name)}: ${oneLine(type)}` : oneLine(name);
  return [typed, ...FLAGS.filter((flag) => attribute[flag])].join(' ');
}

/** A changed model, or why the typed line cannot be read. */
export type LineChange = { readonly diagram: ErDiagram } | { readonly error: string };

/** A new attribute at the end of an entity; an empty line adds nothing. */
export function addAttributeLine(diagram: ErDiagram, entityId: string, text: string): LineChange {
  if (!text.trim()) return { diagram };
  const read = parseAttributeLine(text);
  return 'error' in read ? read : { diagram: addAttribute(diagram, entityId, read.attribute) };
}

/**
 * The attribute at `index` with another line; an empty one removes it. Nothing changes for the line
 * it has already, or when `original` is no longer there.
 */
export function changeAttributeLine(
  diagram: ErDiagram,
  entityId: string,
  index: number,
  original: Attribute,
  text: string,
): LineChange {
  const current = diagram.entities.find((e) => e.id === entityId)?.attributes[index];
  if (current !== original || text === attributeLine(original)) return { diagram };
  if (!text.trim()) return { diagram: removeAttribute(diagram, entityId, index) };
  const read = readChanged(original, text.trim());
  if ('error' in read) return read;
  const { name, type, key, foreign, unique, optional } = read.attribute;
  const changes = { name, type, key, foreign, unique, optional };
  return { diagram: changeAttribute(diagram, entityId, index, changes) };
}

/**
 * The line of a changed attribute. A file may hold a name or type that no line can say, such as
 * `double precision`: left as it was, it is kept, and only the rest of the line is read.
 */
function readChanged(original: Attribute, line: string): ReturnType<typeof parseAttributeLine> {
  const name = oneLine(original.name);
  const type = oneLine(original.type);
  // Whether the parser reads the text back as it stands.
  const plainName = /^[^\s:]+$/.test(original.name);
  const asType = parseAttributeLine(`n: ${original.type}`);
  const plainType = !type || ('attribute' in asType && asType.attribute.type === original.type);

  let rest = line;
  const keptName = !plainName && startsWithWord(rest, name, ':');
  if (keptName) rest = `n${rest.slice(name.length)}`;
  let keptType = false;
  const colon = rest.indexOf(':');
  if (!plainType && colon >= 0) {
    const typed = rest.slice(colon + 1).trimStart();
    keptType = startsWithWord(typed, type);
    if (keptType) rest = `${rest.slice(0, colon)}: t${typed.slice(type.length)}`;
  }

  const read = parseAttributeLine(rest);
  if ('error' in read) return read;
  return {
    attribute: {
      ...read.attribute,
      ...(keptName ? { name: original.name } : {}),
      ...(keptType ? { type: original.type } : {}),
    },
  };
}

/** Whether `text` begins with all of `start`, followed by its end, a space or one of `more`. */
const startsWithWord = (text: string, start: string, more = ''): boolean =>
  text.startsWith(start) &&
  (text.length === start.length || ` ${more}`.includes(text[start.length]!));

/** Choosing what holds already is no change. */
export function setDirection(diagram: ErDiagram, direction: Direction): ErDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : storeDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ErDiagram, spacing: Spacing): ErDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return storeSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an entity has a given position, or a relationship has bends. */
export const isArranged = ({ entities, relationships }: ErDiagram): boolean =>
  entities.some((e) => e.position) || relationships.some((r) => r.bends);

/**
 * The relationship under another label, without the space around it; an empty one removes it. The label
 * as it is changes nothing.
 */
export function changeLabel(diagram: ErDiagram, id: string, label: string): ErDiagram {
  const relationship = diagram.relationships.find((r) => r.id === id);
  if (!relationship || label === (relationship.label ?? '')) return diagram;
  return changeRelationship(diagram, id, { label: label.trim() });
}
