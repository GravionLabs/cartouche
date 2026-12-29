// What the inspectors of the kinds with elements inside others have in common: what is shown for the
// selection, how elements are called in lists, the parent, and what the fields change. A kind says
// what only it knows, and makes the object with it.
import { computed } from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import { commonValue } from '../inspector/common-value';
import { announcer } from './diagram-keys';
import {
  chosenParent,
  type NestedElement,
  type NestedKind,
  parentChoiceOf,
  parentOptionsOf,
} from './nested-changes';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
export const NESTED_ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  element:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

export type End = 'from' | 'to';
const ENDS = [
  { end: 'from', text: 'From' },
  { end: 'to', text: 'To' },
] as const;

/** An element, type or kind to choose. */
export interface Option<T extends string = string> {
  readonly id: T;
  readonly text: string;
  /** Shown, but not to be chosen: it does not fit. */
  readonly refused?: boolean;
}

export interface InspectedElement extends NestedElement {
  /** A kind without names calls its elements by `NestedKind.nameOf`. */
  readonly name?: string;
  readonly stereotype?: string;
  readonly description?: string;
  readonly color?: NodeColor;
}

export interface InspectedRelation {
  readonly id: string;
  /** Absent where a kind has only one kind of relations. */
  readonly kind?: string;
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}

export interface InspectedDiagram<E, R> {
  readonly name: string;
  readonly elements: readonly E[];
  readonly relations: readonly R[];
}

/** Fields to set; one set to `undefined` is removed. */
export interface ElementFields {
  readonly stereotype?: string | undefined;
  readonly description?: string | undefined;
  readonly color?: NodeColor | undefined;
}

export interface RelationFields<K extends string> {
  readonly kind?: K;
  readonly from?: string;
  readonly to?: string;
  readonly label?: string | undefined;
}

/** The kinds a relation of the type can be. */
type KindOf<R extends InspectedRelation> = Extract<R['kind'], string>;

export type Shown<E, R> =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'element'; readonly element: E }
  | { readonly type: 'relation'; readonly relation: R }
  | { readonly type: 'several'; readonly count: number };

/** What is shown for the selected ids; those of nothing in the diagram do not count. */
export function shownFor<E extends InspectedElement, R extends InspectedRelation>(
  { name, elements, relations }: InspectedDiagram<E, R>,
  ids: readonly string[],
): Shown<E, R> {
  const found = ids.flatMap((id): Shown<E, R>[] => {
    const element = elements.find((e) => e.id === id);
    if (element) return [{ type: 'element', element }];
    const relation = relations.find((r) => r.id === id);
    return relation ? [{ type: 'relation', relation }] : [];
  });
  if (found.length > 1) return { type: 'several', count: found.length };
  return found[0] ?? { type: 'diagram', name };
}

/** By id, how each element is called in lists; with its id when the name is not enough. */
export function titlesOf<E extends NestedElement>(
  elements: readonly E[],
  nameOf: (element: E) => string,
): ReadonlyMap<string, string> {
  const count = new Map<string, number>();
  for (const e of elements) count.set(nameOf(e), (count.get(nameOf(e)) ?? 0) + 1);
  return new Map(
    elements.map((e) => {
      const name = nameOf(e);
      return [e.id, count.get(name)! > 1 ? `${name} (${e.id})` : name];
    }),
  );
}

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

/** What a kind gives its inspector. */
export interface NestedInspectorOptions<
  D extends { readonly name: string },
  E extends InspectedElement,
  R extends InspectedRelation,
> {
  readonly store: DocumentStore<D>;
  readonly selection: Selection;
  readonly kind: NestedKind<D, E>;
  /** The relations of the diagram. */
  relations(diagram: D): readonly R[];
  /** The kinds of relations, in the order they are offered, and what they are called. */
  readonly relationKinds: readonly KindOf<R>[];
  readonly relationTexts: Readonly<Record<KindOf<R>, string>>;
  /** Whether a relation of the kind may have the element at this end. */
  fitsEnd(kind: KindOf<R>, end: End, element: E): boolean;
  /** The diagram itself when the change is refused, as with every change here. */
  changeElement(diagram: D, id: string, fields: ElementFields): D;
  changeRelation(diagram: D, id: string, fields: RelationFields<KindOf<R>>): D;
  rename(diagram: D, id: string, name: string): D;
  /** Removes elements and relations. */
  remove(diagram: D, ids: readonly string[]): D;
}

/** Made in a field of the inspector component. */
export class NestedInspector<
  D extends { readonly name: string },
  E extends InspectedElement,
  R extends InspectedRelation,
> {
  readonly icons = NESTED_ICONS;
  readonly ends = ENDS;

  private readonly spoken = announcer();
  readonly announcement = this.spoken.announcement;

  constructor(private readonly of: NestedInspectorOptions<D, E, R>) {}

  readonly shown = computed(() => {
    const model = this.of.store.model();
    const diagram = {
      name: model.name,
      elements: this.of.kind.elements(model),
      relations: this.of.relations(model),
    };
    return shownFor<E, R>(diagram, this.of.selection.ids());
  });

  /** What is shown, as a list: another element gets fields of its own. */
  readonly key = computed(() => {
    const shown = this.shown();
    if (shown.type === 'element') return [shown.element.id];
    return [shown.type === 'relation' ? shown.relation.id : shown.type];
  });

  /** The stereotypes of the diagram, offered while one is typed. */
  readonly stereotypes = computed(() =>
    [
      ...new Set(
        this.of.kind
          .elements(this.of.store.model())
          .flatMap(({ stereotype }) => (stereotype ? [stereotype] : [])),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );

  private readonly titles = computed(() =>
    titlesOf(this.of.kind.elements(this.of.store.model()), this.of.kind.nameOf),
  );

  /** How the element is called in lists. */
  nameOf(id: string): string {
    return this.titles().get(id) ?? id;
  }

  relationKind({ kind }: R): string {
    return this.of.relationTexts[kind as KindOf<R>];
  }

  /** A relation in a list of the element at its other end. */
  entryOf(relation: R, far: End): { readonly id: string; readonly text: string } {
    const name = this.nameOf(relation[far]);
    return { id: relation.id, text: relation.label ? `${name}: ${relation.label}` : name };
  }

  /** The elements each end of the selected relation can be at. */
  readonly endElements = computed<Readonly<Record<End, readonly Option[]>>>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return { from: [], to: [] };
    const { relation } = shown;
    const elements = this.of.kind.elements(this.of.store.model());
    const at = (end: End): readonly Option[] => {
      const chosen = relation[end];
      const options: Option[] = elements
        .filter((element) =>
          element.id === chosen
            ? this.of.fitsEnd(relation.kind as KindOf<R>, end, element)
            : this.fits({ [end]: element.id }),
        )
        .map(({ id }) => ({ id, text: this.nameOf(id) }));
      // What is stored although it does not fit.
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
    };
    return { from: at('from'), to: at('to') };
  });

  /** The kinds that fit both ends of the selected relation. */
  readonly kinds = computed<readonly Option<KindOf<R>>[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return [];
    return this.of.relationKinds
      .filter((kind) => kind === shown.relation.kind || this.fits({ kind }))
      .map((id) => ({ id, text: this.of.relationTexts[id] }));
  });

  /** Whether the selected relation accepts the change. */
  fits(fields: RelationFields<KindOf<R>>): boolean {
    const shown = this.shown();
    if (shown.type !== 'relation') return false;
    const model = this.of.store.model();
    return this.of.changeRelation(model, shown.relation.id, fields) !== model;
  }

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  readonly choice = computed(() =>
    parentChoiceOf(this.of.kind, this.of.store.model(), this.of.selection.ids()),
  );

  /** The options for the parent of the one selected element. */
  readonly parents = computed(() => {
    const shown = this.shown();
    const parent = shown.type === 'element' ? shown.element.parent : undefined;
    return parentOptionsOf(this.of.kind, this.of.store.model(), this.choice(), parent);
  });

  /** Puts the selected elements into another one, `''` for none. */
  move(to: string): void {
    const { store, selection, kind } = this.of;
    const ids = selection.ids();
    let message: string | undefined;
    store.apply((model) => {
      const result = chosenParent(kind, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !store.locked()) this.announce(message);
  }

  announce(message: string): void {
    this.spoken.announce(message);
  }

  select(id: string): void {
    this.of.selection.set([id]);
  }

  // A field of one line drops the line breaks of its text. Saving with the keyboard commits also a
  // field nobody typed in, which must not change the model.

  /** A name that was emptied comes back. */
  setName(id: string, field: HTMLInputElement): void {
    const { store } = this.of;
    const name = () => this.of.kind.elements(store.model()).find((e) => e.id === id)?.name ?? '';
    if (field.value === oneLine(name())) return;
    store.apply((model) => this.of.rename(model, id, field.value));
    field.value = oneLine(name());
  }

  setText(element: E, part: 'stereotype' | 'description', value: string): void {
    const stored = element[part] ?? '';
    if (value === (part === 'stereotype' ? oneLine(stored) : stored)) return;
    this.setElement(element.id, { [part]: value.trim() });
  }

  setElement(id: string, fields: ElementFields): void {
    this.of.store.apply((model) => this.of.changeElement(model, id, fields));
  }

  setRelation(id: string, fields: RelationFields<KindOf<R>>): void {
    this.of.store.apply((model) => this.of.changeRelation(model, id, fields));
  }

  setEnd(id: string, end: End, elementId: string): void {
    this.setRelation(id, { [end]: elementId });
  }

  /** `kind` is the value of one of {@link kinds}. */
  setKind(id: string, kind: string): void {
    this.setRelation(id, { kind: kind as KindOf<R> });
  }

  setLabel(relation: R, value: string): void {
    if (value === oneLine(relation.label ?? '')) return;
    this.setRelation(relation.id, { label: value.trim() });
  }

  /** The selected elements: what a change for several of them applies to. */
  private readonly selected = computed(() => {
    const ids = new Set(this.of.selection.ids());
    return this.of.kind.elements(this.of.store.model()).filter(({ id }) => ids.has(id));
  });

  /** The color of several selected elements. */
  readonly severalColor = computed(() => commonValue(this.selected(), ({ color }) => color));

  /** Colors all of them, as one undo step. */
  setColors(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.of.store.apply((model) =>
      ids.reduce((next, id) => this.of.changeElement(next, id, { color }), model),
    );
  }

  remove(): void {
    const ids = this.of.selection.ids();
    this.of.store.apply((model) => this.of.remove(model, ids));
    this.close();
  }

  close(): void {
    this.of.selection.clear();
  }
}
