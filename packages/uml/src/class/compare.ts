// Two states of a class diagram in one drawing. What was removed is put back into the new diagram,
// where it stays at its old position unless something new stands there; then both are laid out
// together, and what a card with removed members would cover makes room for it.

import {
  ancestorsOf,
  annotationIds,
  bendsAfterMove,
  nestingOf,
  type Point,
  type Rect,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import {
  BADGE,
  changeSummary,
  type Mark,
  fieldChanges,
  merge,
  mergeAnnotations,
  pair,
  withoutCovering,
} from '@gravionlabs/cartouche-drawing';
import {
  attributeSignature,
  diffClassDiagrams,
  matchMembers,
  memberFields,
  methodSignature,
} from './diff';
import { growsWithContent, layoutClassDiagram, PACKAGE_HEAD } from './layout';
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

  // An id of something removed may name something else in the new diagram, also where a package
  // names an unknown one as its parent, or a note or frame names one: what is put back must not give
  // that a meaning.
  const taken = new Set([
    ...[...to.packages, ...to.classes, ...to.relations].map(({ id }) => id),
    ...to.packages.flatMap((p) => p.parent ?? []),
    ...annotationIds(to),
  ]);
  const free = (id: string) => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };
  const renamed = new Map<object, string>();
  const newIds = new Map<string, string>();
  for (const value of [...packages.removed, ...classes.removed, ...relations.removed]) {
    renamed.set(value, free(value.id));
  }
  for (const value of [...packages.removed, ...classes.removed]) {
    newIds.set(value.id, renamed.get(value)!);
  }
  const at = (id: string) => newIds.get(id) ?? id;
  /** The removed relation each one that is put back stands for. */
  const originals = new Map<Relation, Relation>();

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

  const oldPackages = new Set(from.packages.map(({ id }) => id));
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
      (p) => {
        const { parent, ...fields } = p;
        // A parent that the old diagram did not have was none there.
        const held = parent !== undefined && oldPackages.has(parent);
        return { ...fields, id: renamed.get(p)!, ...(held && { parent: at(parent) }) };
      },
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
      (r) => {
        const ghost = { ...r, id: renamed.get(r)!, from: at(r.from), to: at(r.to) };
        originals.set(ghost, r);
        return ghost;
      },
    ),
  };
  const clear = withBends(withoutCovered(diagram, to, marks), from, to, originals, marks);
  const room = spread(clear, new Map(to.classes.map((c) => [c.id, c])));
  for (const [old, now] of room.moved) {
    const mark = marks.get(old);
    if (mark) marks.set(now, mark);
  }

  const targets = new Map([
    ...[...from.packages, ...from.classes, ...from.relations].map(({ id }) => [id, id] as const),
    ...[...renamed].map(([value, id]) => [(value as { id: string }).id, id] as const),
  ]);
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) => targets.get(id),
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  if (merged.annotations.length === 0) return { diagram: room.diagram, marks };
  const both = { ...room.diagram, annotations: merged.annotations };
  const annotations = withoutCovering(
    merged.annotations,
    marks,
    () => coverable(from),
    () => coverable(both, (value) => marks.get(value) !== 'removed'),
  );
  return { diagram: { ...both, annotations }, marks };
}

/** What a removed note must not cover: every class, and every package or the head of a full one. */
function coverable(diagram: ClassDiagram, stays: (value: Class | Package) => boolean = () => true) {
  const { elements, annotations: places } = layoutClassDiagram(diagram);
  const holders = new Set([
    ...diagram.packages.flatMap((p) => p.parent ?? []),
    ...diagram.classes.flatMap((c) => c.package ?? []),
  ]);
  const cards = new Map(
    [...diagram.packages, ...diagram.classes].filter(stays).map(({ id }) => {
      const rect = elements.get(id)!;
      return [id, holders.has(id) ? { ...rect, height: PACKAGE_HEAD } : rect] as const;
    }),
  );
  return { cards, places };
}

/**
 * `diagram` with the bends where its lines are drawn: a relation whose two ends stand elsewhere than
 * in the diagram it comes from, by the same offset, takes its bends along.
 */
function withBends(
  diagram: ClassDiagram,
  from: ClassDiagram,
  to: ClassDiagram,
  originals: ReadonlyMap<Relation, Relation>,
  marks: Map<object, Mark>,
): ClassDiagram {
  if (!diagram.relations.some((r) => r.bends)) return diagram;
  const drawn = layoutClassDiagram(diagram).elements;
  const old = layoutClassDiagram(from).elements;
  const now = layoutClassDiagram(to).elements;
  return {
    ...diagram,
    relations: diagram.relations.map((relation) => {
      if (!relation.bends) return relation;
      const original = originals.get(relation);
      const source = original ?? relation;
      const was = original ? old : now;
      const offset = (id: string, sourceId: string): Point | undefined => {
        const [a, b] = [was.get(sourceId), drawn.get(id)];
        return a && b && { x: b.x - a.x, y: b.y - a.y };
      };
      const start = offset(relation.from, source.from);
      const end = offset(relation.to, source.to);
      if (!start || !end) return relation;
      const bends = bendsAfterMove(relation.bends, start, end);
      if (bends === relation.bends) return relation;
      const next = { ...relation, bends };
      const mark = marks.get(relation);
      if (mark) marks.set(next, mark);
      return next;
    }),
  };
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
 * now: it gives up its position, and the layout finds it a place. A removed package takes what was
 * removed in it with it. So does what would stretch a package around it over something of the new
 * diagram that this was clear of.
 */
function withoutCovered(
  diagram: ClassDiagram,
  to: ClassDiagram,
  marks: Map<object, Mark>,
): ClassDiagram {
  const layout = layoutClassDiagram(to);
  const cards = to.classes.map((c) => layout.elements.get(c.id)!);
  const nesting = nestingOf(diagram.packages);
  /** The packages a class or package lies in. */
  const above = new Map<string, readonly string[]>([
    ...diagram.packages.map((p) => [p.id, ancestorsOf(nesting, p.id)] as const),
    ...diagram.classes.map(
      (c) =>
        [
          c.id,
          c.package === undefined ? [] : [c.package, ...ancestorsOf(nesting, c.package)],
        ] as const,
    ),
  ]);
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
        const inside = [...clear.packages, ...clear.classes].filter((e) =>
          above.get(e.id)!.includes(p.id),
        );
        if (![p, ...inside].some((e) => e.position)) return false;
        const room = drawn.elements.get(p.id)!;
        // A card inside a package is as usual; one over its sign or name is not.
        const head = {
          x: room.x - BADGE,
          y: room.y - BADGE,
          width: room.width + BADGE,
          height: PACKAGE_HEAD + BADGE,
        };
        return (
          to.packages.some(
            ({ id }) => !above.get(p.id)!.includes(id) && overlaps(room, layout.elements.get(id)!),
          ) || cards.some((rect) => overlaps(head, rect))
        );
      })
      .map(({ id }) => id),
  );
  const apart = (a: string, b: string) =>
    a !== b && !above.get(a)!.includes(b) && !above.get(b)!.includes(a);
  const stretched = to.packages.filter(
    ({ id }) =>
      growsWithContent(nesting, id) &&
      [...to.packages, ...to.classes].some(
        (other) =>
          apart(id, other.id) &&
          overlaps(drawn.elements.get(id)!, drawn.elements.get(other.id)!) &&
          !overlaps(layout.elements.get(id)!, layout.elements.get(other.id)!),
      ),
  );
  const left = new Set([...covered, ...stretched.map(({ id }) => id)]);
  const leaves = (element: Class | Package) =>
    marks.get(element) === 'removed' &&
    element.position !== undefined &&
    above.get(element.id)!.some((id) => left.has(id));
  return {
    ...clear,
    packages: clear.packages.map((p) => (covered.has(p.id) || leaves(p) ? free(p) : p)),
    classes: clear.classes.map((c) => (leaves(c) ? free(c) : c)),
  };
}
