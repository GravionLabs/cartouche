// What differs between two entity-relationship diagrams. Entities and relationships are matched by
// their id, whatever their order. Attributes have none: they are matched within their entity by their
// name, those of a repeated name in their order. Notes and frames follow them.

import type { DiagramDiff, DiffOptions, ElementChange } from '@gravionlabs/cartouche-format';
import {
  changed,
  content,
  diffAnnotations,
  fieldChanges,
  type Fields,
  pair,
  type Pairs,
} from '@gravionlabs/cartouche-drawing';
import type { Attribute, Entity, ErDiagram, Relationship } from './model';

/** The {@link DiagramKind.diff} of entity-relationship diagrams. */
export function diffErDiagrams(
  from: ErDiagram,
  to: ErDiagram,
  { positions = false }: DiffOptions = {},
): DiagramDiff {
  let positionsChanged = 0;
  /** The position or bends, when they differ and are to be listed. */
  const moved = (before: Fields, after: Fields) => {
    const fields = fieldChanges(before, after);
    if (fields.length > 0) positionsChanged++;
    return positions ? fields : [];
  };
  const entityNames = new Map([...from.entities, ...to.entities].map((e) => [e.id, e.name]));
  const relationshipName = ({ label, from, to }: Relationship) =>
    label ?? `${entityNames.get(from) ?? from} → ${entityNames.get(to) ?? to}`;
  const byId = <T extends { readonly id: string }>(before: readonly T[], after: readonly T[]) =>
    pair(before, after, ({ id }) => id);

  const changes: ElementChange[] = changed(
    'diagram',
    to.name,
    undefined,
    fieldChanges(diagramFields(from), diagramFields(to)),
  );

  const list = <T extends { readonly id: string }>(
    element: string,
    { removed, added, kept }: Pairs<T>,
    name: (value: T) => string,
    compare: (old: T, now: T) => readonly ElementChange[],
  ) => {
    for (const value of removed) {
      changes.push({ change: 'removed', element, name: name(value), id: value.id });
    }
    for (const value of added) {
      changes.push({ change: 'added', element, name: name(value), id: value.id });
    }
    for (const [old, now] of kept) changes.push(...compare(old, now));
  };

  list(
    'entity',
    byId(from.entities, to.entities),
    (e: Entity) => e.name,
    (old, now) => [
      ...changed('entity', now.name, now.id, [
        ...fieldChanges(entityFields(old), entityFields(now)),
        ...moved({ position: old.position }, { position: now.position }),
      ]),
      ...attributeChanges(old, now),
    ],
  );
  list('relationship', byId(from.relationships, to.relationships), relationshipName, (old, now) =>
    changed('relationship', relationshipName(now), now.id, [
      ...fieldChanges(relationshipFields(old), relationshipFields(now)),
      // Where the line runs is a matter of places, not of content.
      ...moved({ bends: old.bends }, { bends: now.bends }),
    ]),
  );

  const annotations = diffAnnotations(from.annotations ?? [], to.annotations ?? [], { positions });
  return {
    changes: [...changes, ...annotations.changes],
    positionsChanged: positionsChanged + annotations.positionsChanged,
  };
}

/** The attributes of an entity in its two states, paired by their name. */
export const matchAttributes = (
  from: readonly Attribute[],
  to: readonly Attribute[],
): Pairs<Attribute> => pair(from, to, ({ name }) => content(name));

/** The changes of the attributes of an entity, each named `Entity.attribute`. */
function attributeChanges(old: Entity, now: Entity): ElementChange[] {
  const { removed, added, kept } = matchAttributes(old.attributes, now.attributes);
  const name = (a: Attribute) => `${now.name}.${a.name}`;
  const entry = (change: 'added' | 'removed', a: Attribute): ElementChange => ({
    change,
    element: 'attribute',
    name: name(a),
    id: now.id,
  });
  return [
    ...removed.map((a) => entry('removed', a)),
    ...added.map((a) => entry('added', a)),
    ...kept.flatMap(([before, after]) =>
      changed(
        'attribute',
        name(after),
        now.id,
        fieldChanges(attributeFields(before), attributeFields(after)),
      ),
    ),
  ];
}

/** The fields of an attribute as they are compared: an unset flag is `false`. */
export const attributeFields = (a: Attribute): Fields => ({
  name: a.name,
  type: a.type,
  key: a.key ?? false,
  foreign: a.foreign ?? false,
  unique: a.unique ?? false,
  optional: a.optional ?? false,
});

const diagramFields = ({ name, description, direction, spacing }: ErDiagram): Fields => ({
  name,
  description,
  direction,
  spacing,
});

const entityFields = ({ name, description, color }: Entity): Fields => ({
  name,
  description,
  color,
});

const relationshipFields = (r: Relationship): Fields => ({
  from: r.from,
  to: r.to,
  label: r.label,
  identifying: r.identifying ?? false,
  'cardinality.from': r.cardinality.from,
  'cardinality.to': r.cardinality.to,
});
