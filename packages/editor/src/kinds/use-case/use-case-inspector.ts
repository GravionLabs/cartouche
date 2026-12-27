import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  changeUseCaseElement,
  changeUseCaseRelation,
  fitsUseCaseRelationEnd,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseElementChanges,
  type UseCaseElementType,
  type UseCaseRelation,
  type UseCaseRelationChanges,
  type UseCaseRelationKind,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf, parentOptionsOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { removeElements, renameElement, USE_CASE_NESTING } from './use-case-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './use-case-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  element:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

type End = 'from' | 'to';
const ENDS = [
  { end: 'from', text: 'From' },
  { end: 'to', text: 'To' },
] as const;

interface List {
  readonly title: string;
  readonly kind: UseCaseRelationKind;
  /** The ends the selected element may be at; an association is read in both directions. */
  readonly near: readonly End[];
}

/** The relations listed for an element. */
const LISTS: Readonly<Record<UseCaseElementType, readonly List[]>> = {
  actor: [{ title: 'Use cases', kind: 'association', near: ['from', 'to'] }],
  'use-case': [
    { title: 'Actors', kind: 'association', near: ['from', 'to'] },
    { title: 'Includes', kind: 'include', near: ['from'] },
    { title: 'Extends', kind: 'extend', near: ['from'] },
  ],
  system: [],
};

/** An element or kind to choose. */
interface Option<T extends string = string> {
  readonly id: T;
  readonly text: string;
  /** What is stored although it does not fit: shown, but not to be chosen. */
  readonly refused?: boolean;
}

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'element'; readonly element: UseCaseElement }
  | { readonly type: 'relation'; readonly relation: UseCaseRelation }
  | { readonly type: 'several'; readonly count: number };

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, of several elements their color and system, and
 * else the name of the diagram.
 */
@Component({
  selector: 'cx-use-case-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './use-case-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-use-case-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    cx-use-case-inspector .entries {
      display: grid;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    cx-use-case-inspector .entries button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UseCaseInspector {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly ends = ENDS;
  protected readonly stereotypeList = `cx-use-case-stereotypes-${++inspectors}`;

  protected readonly shown = computed<Shown>(() => {
    const { name, elements, relations } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const element = elements.find((e) => e.id === id);
      if (element) return [{ type: 'element', element }];
      const relation = relations.find((r) => r.id === id);
      return relation ? [{ type: 'relation', relation }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    if (shown.type === 'element') return [shown.element.id];
    return [shown.type === 'relation' ? shown.relation.id : shown.type];
  });

  /** The stereotypes of the diagram, offered while one is typed. */
  protected readonly stereotypes = computed(() =>
    [
      ...new Set(
        this.store.model().elements.flatMap(({ stereotype }) => (stereotype ? [stereotype] : [])),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );

  /** How each element is called in lists; with its id when the name is not enough. */
  private readonly titles = computed<ReadonlyMap<string, string>>(() => {
    const { elements } = this.store.model();
    const count = new Map<string, number>();
    for (const e of elements) count.set(elementName(e), (count.get(elementName(e)) ?? 0) + 1);
    return new Map(
      elements.map((e) => {
        const name = elementName(e);
        return [e.id, count.get(name)! > 1 ? `${name} (${e.id})` : name];
      }),
    );
  });

  protected nameOf(id: string): string {
    return this.titles().get(id) ?? id;
  }

  protected relationKind({ kind }: UseCaseRelation): string {
    return RELATION_TEXTS[kind];
  }

  /** The use cases of the selected actor, or the actors of the use case and what it builds on. */
  protected readonly lists = computed(() => {
    const shown = this.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const { elements, relations } = this.store.model();
    const typeOf = (other: string) => elements.find((e) => e.id === other)?.type;
    return LISTS[type].map(({ title, kind, near }) => ({
      title,
      entries: relations
        .filter((r) => r.kind === kind)
        .flatMap((r) => {
          const end = near.find((side) => r[side] === id);
          if (!end) return [];
          const far = r[end === 'from' ? 'to' : 'from'];
          // An association of a file between two of a kind is in neither list.
          if (kind === 'association' && typeOf(far) === type) return [];
          const name = this.nameOf(far);
          return [{ id: r.id, text: r.label ? `${name}: ${r.label}` : name }];
        }),
    }));
  });

  /** The elements each end of the selected relation can be at. */
  protected readonly endElements = computed<Readonly<Record<End, readonly Option[]>>>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return { from: [], to: [] };
    const { relation } = shown;
    const { elements } = this.store.model();
    const at = (end: End): readonly Option[] => {
      const chosen = relation[end];
      const options: Option[] = elements
        .filter(({ id, type }) =>
          id === chosen ? fitsUseCaseRelationEnd(relation.kind, type) : this.fits({ [end]: id }),
        )
        .map(({ id }) => ({ id, text: this.nameOf(id) }));
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
    };
    return { from: at('from'), to: at('to') };
  });

  /** The kinds that fit both ends of the selected relation. */
  protected readonly kinds = computed<readonly Option<UseCaseRelationKind>[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return [];
    return USE_CASE_RELATION_KINDS.filter(
      (kind) => kind === shown.relation.kind || this.fits({ kind }),
    ).map((id) => ({ id, text: RELATION_TEXTS[id] }));
  });

  /** Whether the ends can change places; not where that would close a circle. */
  protected readonly swappable = computed(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return false;
    const { from, to } = shown.relation;
    return this.fits({ from: to, to: from });
  });

  /** Whether the selected relation accepts the change. */
  private fits(changes: UseCaseRelationChanges): boolean {
    const shown = this.shown();
    if (shown.type !== 'relation') return false;
    const model = this.store.model();
    return changeUseCaseRelation(model, shown.relation.id, changes) !== model;
  }

  protected select(id: string): void {
    this.selection.set([id]);
  }

  // A field of one line drops the line breaks of its text. Saving with the keyboard commits also a
  // field nobody typed in, which must not change the model.

  /** A name that was emptied comes back. */
  protected setName(id: string, field: HTMLInputElement): void {
    const name = () => this.store.model().elements.find((e) => e.id === id)?.name ?? '';
    if (field.value === oneLine(name())) return;
    this.store.apply((model) => renameElement(model, id, field.value));
    field.value = oneLine(name());
  }

  protected setText(
    element: UseCaseElement,
    part: 'stereotype' | 'description',
    value: string,
  ): void {
    const stored = element[part] ?? '';
    if (value === (part === 'stereotype' ? oneLine(stored) : stored)) return;
    this.setElement(element.id, { [part]: value.trim() });
  }

  protected setElement(id: string, changes: UseCaseElementChanges): void {
    this.store.apply((model) => changeUseCaseElement(model, id, changes));
  }

  protected setRelation(id: string, changes: UseCaseRelationChanges): void {
    this.store.apply((model) => changeUseCaseRelation(model, id, changes));
  }

  protected setEnd(id: string, end: End, elementId: string): void {
    this.setRelation(id, { [end]: elementId });
  }

  protected swap({ id, from, to }: UseCaseRelation): void {
    this.setRelation(id, { from: to, to: from });
  }

  protected setKind(id: string, kind: string): void {
    this.setRelation(id, { kind: kind as UseCaseRelationKind });
  }

  protected setLabel(relation: UseCaseRelation, value: string): void {
    if (value === oneLine(relation.label ?? '')) return;
    this.setRelation(relation.id, { label: value.trim() });
  }

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(USE_CASE_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected use case. */
  protected readonly parents = computed(() => {
    const shown = this.shown();
    return parentOptionsOf(
      USE_CASE_NESTING,
      this.store.model(),
      this.choice(),
      shown.type === 'element' ? shown.element.parent : undefined,
    );
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(USE_CASE_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  /** The selected elements: what a change for several of them applies to. */
  private readonly selected = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.store.model().elements.filter(({ id }) => ids.has(id));
  });

  /** The color of several selected elements. */
  protected readonly severalColor = computed(() =>
    commonValue(this.selected(), ({ color }) => color),
  );

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) =>
      ids.reduce((next, id) => changeUseCaseElement(next, id, { color }), model),
    );
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }
}
