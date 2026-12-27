import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  C4_ELEMENT_TYPES,
  C4_SHAPES,
  type C4Diagram,
  type C4Element,
  type C4ElementChanges,
  type C4ElementType,
  type C4Relation,
  type C4Shape,
  changeC4Element,
  changeC4Relation,
  holdsElements,
  mayBeRelated,
} from '@gravionlabs/cartouche-c4';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf, parentOptionsOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { C4_NESTING, moveRelationEnd, removeElements, renameElement } from './c4-changes';
import { elementName, SHAPE_TEXTS, TYPE_TEXTS } from './c4-texts';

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

/** The relation with one end at another element; the rules are those of dragging it there. */
const withEnd = (diagram: C4Diagram, { id, from, to }: C4Relation, end: End, at: string) =>
  moveRelationEnd(diagram, {
    id,
    sourceId: end === 'from' ? at : from,
    targetId: end === 'to' ? at : to,
  });

/** Tells the hints of several inspectors apart. */
let inspectors = 0;

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'element'; readonly element: C4Element }
  | { readonly type: 'relation'; readonly relation: C4Relation }
  | { readonly type: 'several'; readonly count: number };

/** An element to choose for an end of a relation. */
interface Option {
  readonly id: string;
  readonly text: string;
  /** What is stored although it does not fit: shown, but not to be chosen. */
  readonly refused?: boolean;
}

/**
 * The fields of the selected element or relation, and else the name of the diagram; several
 * elements can be put into a boundary.
 */
@Component({
  selector: 'cx-c4-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection],
  templateUrl: './c4-inspector.html',
  styles: `
    /* Read by screen readers, not seen. */
    cx-c4-inspector .announcement {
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
export class C4Inspector {
  private readonly store = inject<DocumentStore<C4Diagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly typeOptions = C4_ELEMENT_TYPES;
  protected readonly shapes = C4_SHAPES;
  protected readonly shapeTexts = SHAPE_TEXTS;
  protected readonly ends = ENDS;
  protected readonly typeHint = `cx-c4-type-hint-${++inspectors}`;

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

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(C4_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected element. */
  protected readonly parents = computed(() => {
    const shown = this.shown();
    const parent = shown.type === 'element' ? shown.element.parent : undefined;
    return parentOptionsOf(C4_NESTING, this.store.model(), this.choice(), parent);
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(C4_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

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

  /** A boundary with something in it keeps its type. */
  protected readonly keepsType = computed(() => {
    const shown = this.shown();
    if (shown.type !== 'element' || !holdsElements(shown.element.type)) return false;
    return this.store.model().elements.some((e) => e.parent === shown.element.id);
  });

  /** The elements each end of the selected relation can be at, as on the canvas. */
  protected readonly endElements = computed<Readonly<Record<End, readonly Option[]>>>(() => {
    const shown = this.shown();
    if (shown.type !== 'relation') return { from: [], to: [] };
    const { relation } = shown;
    const model = this.store.model();
    const at = (end: End): readonly Option[] => {
      const chosen = relation[end];
      const options: Option[] = model.elements
        .filter(({ id, type }) =>
          id === chosen ? mayBeRelated(type) : withEnd(model, relation, end, id) !== model,
        )
        .map(({ id }) => ({ id, text: this.nameOf(id) }));
      return options.some(({ id }) => id === chosen)
        ? options
        : [...options, { id: chosen, text: this.nameOf(chosen), refused: true }];
    };
    return { from: at('from'), to: at('to') };
  });

  // A field of one line drops the line breaks of its text, and saving with the keyboard commits also
  // a field nobody typed in, which must not change the model. What the model does not take, such as
  // an emptied name, leaves the field as before.

  protected setName(id: string, field: HTMLInputElement): void {
    this.commit(
      field,
      () => this.element(id)?.name,
      (model) => renameElement(model, id, field.value),
    );
  }

  protected setElementText(
    id: string,
    part: 'description' | 'technology',
    field: HTMLInputElement | HTMLTextAreaElement,
  ): void {
    this.commit(
      field,
      () => this.element(id)?.[part],
      (model) => changeC4Element(model, id, { [part]: field.value.trim() }),
    );
  }

  protected setRelationText(
    id: string,
    part: 'text' | 'technology',
    field: HTMLInputElement,
  ): void {
    this.commit(
      field,
      () => this.store.model().relations.find((r) => r.id === id)?.[part],
      (model) => changeC4Relation(model, id, { [part]: field.value.trim() }),
    );
  }

  protected setElement(id: string, changes: C4ElementChanges): void {
    this.store.apply((model) => changeC4Element(model, id, changes));
  }

  protected setExternal(id: string, box: HTMLInputElement): void {
    this.setElement(id, { external: box.checked });
    box.checked = this.element(id)?.external ?? false;
  }

  /** A change to a boundary takes the relations of the element along: that is said. */
  protected setType(id: string, type: string): void {
    const relations = () => this.store.model().relations.length;
    const before = relations();
    this.setElement(id, { type: type as C4ElementType });
    const removed = before - relations();
    if (removed > 0) {
      this.spoken.announce(removed === 1 ? '1 relation removed' : `${removed} relations removed`);
    }
  }

  protected setShape(id: string, shape: string): void {
    this.setElement(id, { shape: shape as C4Shape });
  }

  protected setEnd(relation: C4Relation, end: End, id: string): void {
    this.store.apply((model) => withEnd(model, relation, end, id));
  }

  private element(id: string): C4Element | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  private commit(
    field: HTMLInputElement | HTMLTextAreaElement,
    stored: () => string | undefined,
    change: (model: C4Diagram) => C4Diagram,
  ): void {
    const shown = () => {
      const text = stored() ?? '';
      return field instanceof HTMLTextAreaElement ? text : text.replace(/[\r\n]/g, '');
    };
    if (field.value === shown()) return;
    this.store.apply(change);
    field.value = shown();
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
