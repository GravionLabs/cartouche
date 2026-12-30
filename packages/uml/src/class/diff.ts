// What differs between two class diagrams. Packages, classes and relations are matched by their id,
// whatever their order. Members have none: they are matched within their class by their name,
// overloaded methods first by their parameters. Notes and frames follow them.

import type { DiagramDiff, DiffOptions, ElementChange } from '@gravionlabs/cartouche-format';
import {
  changed,
  content,
  diffAnnotations,
  type Fields,
  fieldChanges,
  pair,
  type Pairs,
} from '@gravionlabs/cartouche-drawing';
import { formatAttribute, formatMethod } from './member';
import type { Attribute, Class, ClassDiagram, Method, Package, Relation } from './model';

/** The {@link DiagramKind.diff} of class diagrams. */
export function diffClassDiagrams(
  from: ClassDiagram,
  to: ClassDiagram,
  { positions = false }: DiffOptions = {},
): DiagramDiff {
  let positionsChanged = 0;
  /** The fields of position, size and bends that differ, when they are to be listed. */
  const moved = (before: Fields, after: Fields) => {
    const fields = fieldChanges(before, after);
    if (fields.length > 0) positionsChanged++;
    return positions ? fields : [];
  };
  const classNames = new Map([...from.classes, ...to.classes].map((c) => [c.id, c.name]));
  const relationName = ({ label, from, to }: Relation) =>
    label ?? `${classNames.get(from) ?? from} → ${classNames.get(to) ?? to}`;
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
    'package',
    byId(from.packages, to.packages),
    (p: Package) => p.name,
    (old, now) =>
      changed('package', now.name, now.id, [
        ...fieldChanges(packageFields(old), packageFields(now)),
        ...moved(
          { position: old.position, size: old.size },
          { position: now.position, size: now.size },
        ),
      ]),
  );
  list(
    'class',
    byId(from.classes, to.classes),
    (c: Class) => c.name,
    (old, now) => [
      ...changed('class', now.name, now.id, [
        ...fieldChanges(classFields(old), classFields(now)),
        ...moved({ position: old.position }, { position: now.position }),
      ]),
      ...members(
        'attribute',
        now,
        old.attributes,
        now.attributes,
        formatAttribute,
        attributeSignature,
      ),
      ...members('method', now, old.methods, now.methods, formatMethod, methodSignature),
    ],
  );
  list('relation', byId(from.relations, to.relations), relationName, (old, now) =>
    changed('relation', relationName(now), now.id, [
      ...fieldChanges(relationFields(old), relationFields(now)),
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

export const attributeSignature = ({ name }: Attribute): string => content(name);
export const methodSignature = ({ name, params }: Method): string => content([name, params]);

/** The members of a class in its two states, paired by their signature, then by their name. */
export function matchMembers<T extends Attribute | Method>(
  from: readonly T[],
  to: readonly T[],
  signature: (member: T) => string,
): Pairs<T> {
  const exact = pair(from, to, signature);
  // What is left is told by its name: a method whose parameters changed.
  const named = pair(exact.removed, exact.added, ({ name }) => name);
  return { removed: named.removed, added: named.added, kept: [...exact.kept, ...named.kept] };
}

/** The changes of the attributes or methods of a class, each named `Class.member`. */
function members<T extends Attribute | Method>(
  element: 'attribute' | 'method',
  owner: Class,
  from: readonly T[],
  to: readonly T[],
  format: (member: T) => string,
  signature: (member: T) => string,
): ElementChange[] {
  const { removed, added, kept } = matchMembers(from, to, signature);
  const name = (member: T) => `${owner.name}.${member.name}`;
  const entry = (change: 'added' | 'removed', member: T): ElementChange => ({
    change,
    element,
    // With the whole line for a method, which may be one of several of its name.
    name: element === 'method' ? `${owner.name}.${format(member)}` : name(member),
    id: owner.id,
  });
  return [
    ...removed.map((member) => entry('removed', member)),
    ...added.map((member) => entry('added', member)),
    ...kept.flatMap(([old, now]) =>
      changed(element, name(now), owner.id, fieldChanges(memberFields(old), memberFields(now))),
    ),
  ];
}

/** The fields of a member as they are compared: an unset mark is `false`, as for a class. */
export const memberFields = (member: Attribute | Method) => ({
  ...member,
  static: member.static ?? false,
  ...('params' in member && { abstract: (member as Method).abstract ?? false }),
});

const diagramFields = ({ name, description, direction, spacing }: ClassDiagram) => ({
  name,
  description,
  direction,
  spacing,
});

const packageFields = ({ name, parent, layer, description }: Package) => ({
  name,
  parent,
  layer,
  description,
});

const classFields = (c: Class) => ({
  name: c.name,
  package: c.package,
  stereotype: c.stereotype,
  abstract: c.abstract ?? false,
  values: c.values,
  notes: c.notes,
  color: c.color,
});

const relationFields = ({ kind, from, to, navigable, label, multiplicity }: Relation) => ({
  kind,
  from,
  to,
  navigable,
  label,
  'multiplicity.from': multiplicity?.from,
  'multiplicity.to': multiplicity?.to,
});
