// Two states of a class diagram in one drawing. What was removed is put back into the new diagram,
// where it stays at its old position unless something new stands there; then both are laid out
// together, and what a card with removed members would cover makes room for it.

import type { Rect, SvgOptions } from '@gravionlabs/cartouche-format';
import {
  BADGE,
  changeSummary,
  type Mark,
  fieldChanges,
  merge,
  pair,
} from '@gravionlabs/cartouche-drawing';
import {
  attributeSignature,
  diffClassDiagrams,
  matchMembers,
  memberFields,
  methodSignature,
} from './diff';
import { layoutClassDiagram, PACKAGE_HEAD } from './layout';
import type { Attribute, Class, ClassDiagram, Method, Package, Relation } from './model';
import { classSize } from './size';
import { spread } from './spread';
import { drawClassDiagram, renderClassDiagramSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of class diagrams. */
export function renderClassDiagramDiffSvg(
  from: ClassDiagram,
  to: ClassDiagram,
  options: SvgOptions = {},
): string {
  const diff = diffClassDiagrams(from, to);
  if (diff.changes.length === 0 && diff.positionsChanged === 0) {
    return renderClassDiagramSvg(to, options);
  }
  const { diagram, marks } = together(from, to, diff.changes);
  return drawClassDiagram(diagram, options, { marks, now: to, summary: changeSummary(diff) });
}

/** The new diagram with what was removed, and the mark of everything in it that has one. */
function together(
  from: ClassDiagram,
  to: ClassDiagram,
  changes: ReturnType<typeof diffClassDiagrams>['changes'],
): { diagram: ClassDiagram; marks: ReadonlyMap<object, Mark> } {
  const marks = new Map<object, Mark>();
  const byId = <T extends { readonly id: string }>(old: readonly T[], now: readonly T[]) =>
    pair(old, now, ({ id }) => id);
  const packages = byId(from.packages, to.packages);
  const classes = byId(from.classes, to.classes);
  const relations = byId(from.relations, to.relations);

  // An id of something removed may name something else in the new diagram.
  const taken = new Set([...to.packages, ...to.classes, ...to.relations].map(({ id }) => id));
  const renamed = new Map<object, string>();
  const newIds = new Map<string, string>();
  for (const value of [...packages.removed, ...classes.removed, ...relations.removed]) {
    let { id } = value;
    while (taken.has(id)) id += '~';
    taken.add(id);
    renamed.set(value, id);
  }
  for (const value of [...packages.removed, ...classes.removed]) {
    newIds.set(value.id, renamed.get(value)!);
  }
  const at = (id: string) => newIds.get(id) ?? id;

  const changedIds = (element: string) =>
    new Set(
      changes.filter((c) => c.change === 'changed' && c.element === element).map(({ id }) => id!),
    );
  /** The list of the new diagram with the removed ones, each marked. */
  const list = <T extends { readonly id: string }>(
    element: string,
    old: readonly T[],
    now: readonly T[],
    { added, kept }: ReturnType<typeof byId<T>>,
    result: (value: T) => T,
    back: (value: T) => T,
  ): T[] => {
    const changed = changedIds(element);
    const is = new Map(kept);
    const stays = new Map(
      now.map((value) => {
        const next = result(value);
        const mark = added.includes(value)
          ? 'added'
          : changed.has(value.id)
            ? 'changed'
            : undefined;
        if (mark) marks.set(next, mark);
        return [value, next] as const;
      }),
    );
    return merge(
      [...stays.values()],
      old,
      (value) => stays.get(is.get(value)!),
      (value) => {
        if (!renamed.has(value)) return undefined;
        const ghost = back(value);
        marks.set(ghost, 'removed');
        return ghost;
      },
    );
  };

  const oldClass = new Map(classes.kept.map(([old, now]) => [now, old]));
  const withMembers = (now: Class): Class => {
    const old = oldClass.get(now);
    if (!old) return { ...now };
    return {
      ...now,
      attributes: members(old.attributes, now.attributes, attributeSignature, marks),
      methods: members(old.methods, now.methods, methodSignature, marks),
    };
  };

  const diagram: ClassDiagram = {
    ...to,
    packages: list<Package>(
      'package',
      from.packages,
      to.packages,
      packages,
      (p) => ({ ...p }),
      (p) => ({ ...p, id: renamed.get(p)! }),
    ),
    classes: list<Class>('class', from.classes, to.classes, classes, withMembers, (c) => ({
      ...c,
      id: renamed.get(c)!,
      ...(c.package !== undefined && { package: at(c.package) }),
    })),
    relations: list<Relation>(
      'relation',
      from.relations,
      to.relations,
      relations,
      (r) => ({ ...r }),
      (r) => ({ ...r, id: renamed.get(r)!, from: at(r.from), to: at(r.to) }),
    ),
  };
  const clear = withoutCovered(diagram, to, marks);
  const room = spread(clear, new Map(to.classes.map((c) => [c.id, c])));
  for (const [old, now] of room.moved) {
    const mark = marks.get(old);
    if (mark) marks.set(now, mark);
  }
  return { diagram: room.diagram, marks };
}

/** The members of a kept class with the removed ones, each marked. */
function members<T extends Attribute | Method>(
  old: readonly T[],
  now: readonly T[],
  signature: (member: T) => string,
  marks: Map<object, Mark>,
): T[] {
  const { removed, added, kept } = matchMembers(old, now, signature);
  for (const member of added) marks.set(member, 'added');
  for (const [before, after] of kept) {
    if (fieldChanges(memberFields(before), memberFields(after)).length > 0)
      marks.set(after, 'changed');
  }
  const is = new Map(kept);
  return merge(
    now,
    old,
    (member) => is.get(member),
    (member) => {
      if (!removed.includes(member)) return undefined;
      marks.set(member, 'removed');
      return member;
    },
  );
}

/**
 * A removed class or package cannot stand where it was when something of the new diagram stands there
 * now: it gives up its position, and the layout finds it a place. A removed package takes its removed
 * classes with it.
 */
function withoutCovered(
  diagram: ClassDiagram,
  to: ClassDiagram,
  marks: Map<object, Mark>,
): ClassDiagram {
  const layout = layoutClassDiagram(to);
  const cards = to.classes.map((c) => layout.elements.get(c.id)!);
  const packages = to.packages.map((p) => layout.elements.get(p.id)!);
  const overlaps = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const free = <T extends Class | Package>(value: T): T => {
    const { position: _, ...rest } = value;
    marks.set(rest, 'removed');
    return rest as T;
  };

  const clear: ClassDiagram = {
    ...diagram,
    classes: diagram.classes.map((c) => {
      if (marks.get(c) !== 'removed' || !c.position) return c;
      const room = { ...c.position, ...classSize(c) };
      return cards.some((rect) => overlaps(room, rect)) ? free(c) : c;
    }),
  };

  const drawn = layoutClassDiagram(clear);
  const covered = new Set(
    clear.packages
      .filter((p) => {
        if (marks.get(p) !== 'removed') return false;
        if (!p.position && !clear.classes.some((c) => c.package === p.id && c.position)) {
          return false;
        }
        const room = drawn.elements.get(p.id)!;
        // A card inside a package is as usual; one over its sign or name is not.
        const head = {
          x: room.x - BADGE,
          y: room.y - BADGE,
          width: room.width + BADGE,
          height: PACKAGE_HEAD + BADGE,
        };
        return (
          packages.some((rect) => overlaps(room, rect)) ||
          cards.some((rect) => overlaps(head, rect))
        );
      })
      .map(({ id }) => id),
  );
  return {
    ...clear,
    packages: clear.packages.map((p) => (covered.has(p.id) ? free(p) : p)),
    classes: clear.classes.map((c) =>
      marks.get(c) === 'removed' && c.position && c.package !== undefined && covered.has(c.package)
        ? free(c)
        : c,
    ),
  };
}
