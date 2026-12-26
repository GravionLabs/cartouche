import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  changeComponentElement,
  changeComponentRelation,
  COMPONENT_RELATION_KINDS,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentElementChanges,
  type ComponentRelation,
  type ComponentRelationChanges,
  type ComponentRelationKind,
  fitsRelationEnd,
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
import { COMPONENT_NESTING, removeElements, renameElement } from './component-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './component-texts';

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

/** The relations listed for a component, from it, and for an interface, to it. */
const LISTS = {
  component: [
    { kind: 'provides', title: 'Provides', near: 'from', far: 'to' },
    { kind: 'requires', title: 'Requires', near: 'from', far: 'to' },
  ],
  interface: [
    { kind: 'provides', title: 'Provided by', near: 'to', far: 'from' },
    { kind: 'requires', title: 'Required by', near: 'to', far: 'from' },
  ],
  package: [],
} as const;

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
  | { readonly type: 'element'; readonly element: ComponentElement }
  | { readonly type: 'relation'; readonly relation: ComponentRelation }
  | { readonly type: 'several'; readonly count: number };

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, and else the name of the diagram; several
 * elements can be colored and put into a package or component.
 */
@Component({
  selector: 'cx-component-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './component-inspector.html',
  styles: `
    cx-component-inspector .entries {
      display: grid;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    cx-component-inspector .entries button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
    /* Read by screen readers, not seen. */
    cx-component-inspector .announcement {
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
export class ComponentInspector {
  private readonly store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly ends = ENDS;
  protected readonly stereotypeList = `cx-component-stereotypes-${++inspectors}`;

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

  protected relationKind({ kind }: ComponentRelation): string {
    return RELATION_TEXTS[kind];
  }

  /** What the selected component or interface provides and requires, or who does it. */
  protected readonly lists = computed(() => {
    const shown = this.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const { relations } = this.store.model();
    return LISTS[type].map(({ kind, title, near, far }) => ({
      title,
      entries: relations
        .filter((r) => r.kind === kind && r[near] === id)
        .map((r) => ({
          id: r.id,
          text: r.label ? `${this.nameOf(r[far])}: ${r.label}` : this.nameOf(r[far]),
        })),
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
          id === chosen ? fitsRelationEnd(relation.kind, end, type) : this.fits({ [end]: id }),
        )
        .map(({ id }) => ({ id, text: this.nameOf(id) }));
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
    };
    return { from: at('from'), to: at('to') };
  });

  /** The kinds that fit both ends of the selected relation. */
  protected readonly kinds = computed<readonly Option<ComponentRelationKind>[]>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return [];
    return COMPONENT_RELATION_KINDS.filter(
      (kind) => kind === shown.relation.kind || this.fits({ kind }),
    ).map((id) => ({ id, text: RELATION_TEXTS[id] }));
  });

  /** Whether the selected relation accepts the change. */
  private fits(changes: ComponentRelationChanges): boolean {
    const shown = this.shown();
    if (shown.type !== 'relation') return false;
    const model = this.store.model();
    return changeComponentRelation(model, shown.relation.id, changes) !== model;
  }

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(COMPONENT_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected element. */
  protected readonly parents = computed(() => {
    const shown = this.shown();
    const parent = shown.type === 'element' ? shown.element.parent : undefined;
    return parentOptionsOf(COMPONENT_NESTING, this.store.model(), this.choice(), parent);
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(COMPONENT_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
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
    element: ComponentElement,
    part: 'stereotype' | 'description',
    value: string,
  ): void {
    const stored = element[part] ?? '';
    if (value === (part === 'stereotype' ? oneLine(stored) : stored)) return;
    this.setElement(element.id, { [part]: value.trim() });
  }

  protected setElement(id: string, changes: ComponentElementChanges): void {
    this.store.apply((model) => changeComponentElement(model, id, changes));
  }

  protected setRelation(id: string, changes: ComponentRelationChanges): void {
    this.store.apply((model) => changeComponentRelation(model, id, changes));
  }

  protected setEnd(id: string, end: End, elementId: string): void {
    this.setRelation(id, { [end]: elementId });
  }

  protected setKind(id: string, kind: string): void {
    this.setRelation(id, { kind: kind as ComponentRelationKind });
  }

  protected setLabel(relation: ComponentRelation, value: string): void {
    if (value === oneLine(relation.label ?? '')) return;
    this.setRelation(relation.id, { label: value.trim() });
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
      ids.reduce((next, id) => changeComponentElement(next, id, { color }), model),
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
