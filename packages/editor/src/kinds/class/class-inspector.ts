import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  type Attribute,
  changeClass,
  changePackage,
  changeRelation,
  addAttribute,
  addMethod,
  addValue,
  changeValue,
  ENUMERATION_STEREOTYPES,
  moveValue,
  removeValue,
  type Changes,
  type Class,
  type ClassDiagram,
  formatAttribute,
  formatMethod,
  type Method,
  NAVIGABILITIES,
  type Package,
  parseMemberLine,
  type Relation,
  RELATION_KINDS,
  removeAttribute,
  removeMethod,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { Icon } from '../../shell/icon';
import { announcer } from '../diagram-keys';
import {
  changingParentOf,
  parentChangeTextOf,
  parentChoiceOf,
  parentOptionsOf,
} from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { changeMember, PACKAGE_NESTING, putIntoPackage, removeElements } from './class-changes';
import { RELATION_KIND_TEXTS } from './relation-kinds';

// Material Icons (Apache 2.0): "crop_square", "folder", "trending_flat", "select_all".
const ICONS = {
  class:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  package:
    'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

/** The line being added, among the errors of the lines. */
const ADDED = 'added';

type Shown =
  | { readonly type: 'none' }
  | { readonly type: 'class'; readonly element: Class }
  | { readonly type: 'package'; readonly element: Package }
  | { readonly type: 'relation'; readonly element: Relation }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected class, relation or package, of several classes their package and color,
 * of several with packages among them the package to move them into; nothing when nothing is
 * selected.
 */
@Component({
  selector: 'cx-class-inspector',
  imports: [
    ColorSwatches,
    Icon,
    InspectorFrame,
    InspectorSection,
    NestingSection,
    SeveralColorSection,
  ],
  templateUrl: './class-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-class-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassInspector {
  private readonly store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly kinds = RELATION_KINDS;
  protected readonly kindTexts = RELATION_KIND_TEXTS;
  protected readonly formatAttribute = formatAttribute;
  protected readonly formatMethod = formatMethod;
  protected readonly added = ADDED;

  protected readonly diagram = this.store.model;

  protected readonly shown = computed<Shown>(() => {
    const { classes, packages, relations } = this.diagram();
    const ids = this.selection.ids();
    const found: Shown[] = ids.flatMap((id): Shown[] => {
      const c = classes.find((e) => e.id === id);
      if (c) return [{ type: 'class', element: c }];
      const p = packages.find((e) => e.id === id);
      if (p) return [{ type: 'package', element: p }];
      const r = relations.find((e) => e.id === id);
      return r ? [{ type: 'relation', element: r }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'none' };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'none' || shown.type === 'several' ? shown.type : shown.element.id];
  });

  /** Why lines of members could not be read, by member; gone with another selection. */
  protected readonly errors = linkedSignal<string, ReadonlyMap<object | string, string>>({
    source: () => this.key()[0]!,
    computation: () => new Map(),
  });

  /** Whether the class has a list of values: an enumeration, or one that has some already. */
  protected hasValues({ stereotype, values }: Class): boolean {
    return values !== undefined || ENUMERATION_STEREOTYPES.includes(stereotype ?? '');
  }

  protected nameOf(classId: string): string {
    return this.diagram().classes.find((c) => c.id === classId)?.name ?? classId;
  }

  protected classesIn(packageId: string): number {
    return this.diagram().classes.filter((c) => c.package === packageId).length;
  }

  /** The selected classes: what a change for several of them applies to. */
  private readonly selected = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.diagram().classes.filter(({ id }) => ids.has(id));
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** Where several selected elements can be put; only when a package is among them. */
  protected readonly nesting = computed(() => {
    const ids = this.selection.ids();
    return this.diagram().packages.some((p) => ids.includes(p.id))
      ? parentChoiceOf(PACKAGE_NESTING, this.diagram(), ids)
      : undefined;
  });

  /** What the field `Parent` of a package offers: none that would give a circle. */
  protected parentsOf({ id, parent }: Package) {
    const choice = parentChoiceOf(PACKAGE_NESTING, this.diagram(), [id]);
    return parentOptionsOf(PACKAGE_NESTING, this.diagram(), choice, parent);
  }

  /** Puts the selected packages and classes into the package, `''` for none, as one undo step. */
  protected move(to: string): void {
    const ids = this.selection.ids();
    const parent = to || undefined;
    const model = this.diagram();
    const message = parentChangeTextOf(PACKAGE_NESTING, model, ids, parent);
    // An element of a circle of parents counts as in none; "None" still has to take its parent away.
    const changing = ids.length === 1 ? ids : changingParentOf(PACKAGE_NESTING, model, ids, parent);
    this.store.apply((diagram) =>
      changing.reduce((next, id) => putIntoPackage(next, id, parent), diagram),
    );
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  /** The color of several selected classes. */
  protected readonly severalColor = computed(() =>
    commonValue(this.selected(), ({ color }) => color),
  );

  /** The package of several selected classes. */
  protected readonly severalPackage = computed(() =>
    commonValue(this.selected(), (c) => c.package),
  );

  /** Puts all of them into the package, or with `undefined` into none, as one undo step. */
  protected setPackages(within: string | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) =>
      ids.reduce((next, id) => changeClass(next, id, { package: within }), model),
    );
  }

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) => ids.reduce((next, id) => changeClass(next, id, { color }), model));
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }

  // A field that was emptied although it is needed, gets its value back: the model does not change,
  // so the binding would not.

  protected setClass(id: string, changes: Changes<Class>): void {
    this.store.apply((model) => changeClass(model, id, changes));
  }

  protected setClassName(id: string, field: HTMLInputElement): void {
    this.setClass(id, { name: field.value.trim() });
    field.value = this.nameOf(id);
  }

  protected setNotes(id: string, text: string): void {
    this.setClass(id, { notes: text.split('\n').map((note) => note.trim()) });
  }

  protected addValue(classId: string, field: HTMLInputElement): void {
    this.store.apply((model) => addValue(model, classId, field.value.trim()));
    field.value = '';
  }

  protected setValue(classId: string, index: number, field: HTMLInputElement): void {
    this.store.apply((model) => changeValue(model, classId, index, field.value.trim()));
    field.value = this.diagram().classes.find((c) => c.id === classId)?.values?.[index] ?? '';
  }

  protected moveValue(classId: string, from: number, to: number): void {
    this.store.apply((model) => moveValue(model, classId, from, to));
  }

  protected removeValue(classId: string, index: number): void {
    this.store.apply((model) => removeValue(model, classId, index));
  }

  protected setPackage(id: string, changes: Changes<Package>): void {
    this.store.apply((model) => changePackage(model, id, changes));
  }

  protected setPackageName(id: string, field: HTMLInputElement): void {
    this.setPackage(id, { name: field.value.trim() });
    field.value = this.diagram().packages.find((p) => p.id === id)?.name ?? '';
  }

  protected setRelation(id: string, changes: Changes<Relation>): void {
    this.store.apply((model) => changeRelation(model, id, changes));
  }

  protected setKind(id: string, value: string): void {
    const kind = RELATION_KINDS.find((known) => known === value);
    // What is navigable is said of an association; another kind starts without it.
    if (kind) this.setRelation(id, { kind, navigable: undefined });
  }

  protected setNavigable(id: string, value: string): void {
    this.setRelation(id, { navigable: NAVIGABILITIES.find((known) => known === value) });
  }

  protected setMultiplicity(relation: Relation, end: 'from' | 'to', value: string): void {
    this.setRelation(relation.id, {
      multiplicity: { ...relation.multiplicity, [end]: value.trim() },
    });
  }

  /** Adds the member of the line; a line that cannot be read stays and shows why. */
  protected addMember(classId: string, field: HTMLInputElement): void {
    const read = parseMemberLine(field.value);
    if ('error' in read) {
      this.setError(ADDED, read.error);
      return;
    }
    this.store.apply((model) =>
      'method' in read
        ? addMethod(model, classId, read.method)
        : addAttribute(model, classId, read.attribute),
    );
    this.setError(ADDED, undefined);
    field.value = '';
  }

  /** A changed line of a member; it moves to the other list when it says so. */
  protected setMember(
    classId: string,
    list: 'attributes' | 'methods',
    index: number,
    member: Attribute | Method,
    line: string,
  ): void {
    let error: string | undefined;
    this.store.apply((model) => {
      const change = changeMember(model, classId, list, index, member, line);
      if (!('error' in change)) return change.diagram;
      error = change.error;
      return model;
    });
    this.setError(member, error);
  }

  protected removeMember(classId: string, list: 'attributes' | 'methods', index: number): void {
    const remove = list === 'attributes' ? removeAttribute : removeMethod;
    this.store.apply((model) => remove(model, classId, index));
  }

  protected setError(at: object | string, error: string | undefined): void {
    // A line that is only tried is not finished.
    if (this.store.previewing) return;
    if (error === undefined && !this.errors().has(at)) return;
    this.errors.update((errors) => {
      const next = new Map(errors);
      if (error === undefined) next.delete(at);
      else next.set(at, error);
      return next;
    });
  }
}
