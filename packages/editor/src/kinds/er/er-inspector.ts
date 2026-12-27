import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  linkedSignal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  addAttribute,
  type Attribute,
  CARDINALITIES,
  type Cardinality,
  changeAttribute,
  changeEntity,
  changeRelationship,
  type Changes,
  type Entity,
  ER_MARKERS,
  type ErDiagram,
  moveAttribute,
  parseAttributeLine,
  type Relationship,
  removeAttribute,
} from '@gravionlabs/cartouche-er';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { commonValue } from '../../inspector/common-value';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { Icon } from '../../shell/icon';
import { CARDINALITY_TEXTS } from './cardinality-texts';
import { removeElements, renameEntity } from './er-changes';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  entity:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relationship: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

const FLAGS = [
  { flag: 'key', text: 'Key' },
  { flag: 'foreign', text: 'Foreign' },
  { flag: 'unique', text: 'Unique' },
  { flag: 'optional', text: 'Optional' },
] as const;

const ENDS = ['from', 'to'] as const;

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'entity'; readonly element: Entity }
  | { readonly type: 'relationship'; readonly element: Relationship }
  | { readonly type: 'several'; readonly count: number };

/**
 * The fields of the selected entity or relationship, of several entities their color, and else the
 * name of the diagram.
 */
@Component({
  selector: 'cx-er-inspector',
  imports: [ColorSwatches, Icon, InspectorFrame, InspectorSection, SeveralColorSection],
  templateUrl: './er-inspector.html',
  styleUrl: './er-inspector.css',
  // The styles reach the frame; every rule starts with `cx-er-inspector`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErInspector {
  private readonly store = inject<DocumentStore<ErDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly injector = inject(Injector);
  private readonly message = viewChild<ElementRef<HTMLElement>>('explanation');

  protected readonly icons = ICONS;
  protected readonly flags = FLAGS;
  protected readonly ends = ENDS;
  protected readonly cardinalities = CARDINALITIES;
  protected readonly cardinalityTexts = CARDINALITY_TEXTS;

  protected readonly diagram = this.store.model;

  protected readonly shown = computed<Shown>(() => {
    const { name, entities, relationships } = this.diagram();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const entity = entities.find((e) => e.id === id);
      if (entity) return [{ type: 'entity', element: entity }];
      const r = relationships.find((e) => e.id === id);
      return r ? [{ type: 'relationship', element: r }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    return [shown.type === 'diagram' || shown.type === 'several' ? shown.type : shown.element.id];
  });

  /** Why the line of a new attribute could not be read; gone with another selection. */
  protected readonly error = linkedSignal<string, string | undefined>({
    source: () => this.key()[0]!,
    computation: () => undefined,
  });

  protected nameOf(entityId: string): string {
    return this.diagram().entities.find((e) => e.id === entityId)?.name ?? entityId;
  }

  /** The sign at the end of a line, as it is drawn. */
  protected sign(cardinality: Cardinality): string {
    return ER_MARKERS[`${cardinality}-end`].path;
  }

  /** The selected entities: what a change for several of them applies to. */
  private readonly selected = computed(() => {
    const ids = new Set(this.selection.ids());
    return this.diagram().entities.filter(({ id }) => ids.has(id));
  });

  /** The color of several selected entities. */
  protected readonly severalColor = computed(() =>
    commonValue(this.selected(), ({ color }) => color),
  );

  /** Colors all of them, as one undo step. */
  protected setColors(color: NodeColor | undefined): void {
    const ids = this.selected().map(({ id }) => id);
    this.store.apply((model) => ids.reduce((next, id) => changeEntity(next, id, { color }), model));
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

  protected setName(id: string, field: HTMLInputElement): void {
    this.store.apply((model) => renameEntity(model, id, field.value));
    field.value = this.nameOf(id);
  }

  protected setEntity(id: string, changes: Changes<Entity>): void {
    this.store.apply((model) => changeEntity(model, id, changes));
  }

  protected setAttribute(entityId: string, index: number, changes: Changes<Attribute>): void {
    this.store.apply((model) => changeAttribute(model, entityId, index, changes));
  }

  protected setAttributeName(entityId: string, index: number, field: HTMLInputElement): void {
    this.setAttribute(entityId, index, { name: field.value.trim() });
    const entity = this.diagram().entities.find((e) => e.id === entityId);
    field.value = entity?.attributes[index]?.name ?? '';
  }

  protected setFlag(
    entityId: string,
    index: number,
    flag: (typeof FLAGS)[number]['flag'],
    set: boolean,
  ): void {
    this.setAttribute(entityId, index, { [flag]: set });
  }

  protected moveAttribute(entityId: string, from: number, to: number): void {
    this.store.apply((model) => moveAttribute(model, entityId, from, to));
  }

  protected removeAttribute(entityId: string, index: number): void {
    this.store.apply((model) => removeAttribute(model, entityId, index));
  }

  /** Adds the attribute of the line; a line that cannot be read stays and shows why. */
  protected addAttribute(entityId: string, field: HTMLInputElement): void {
    const read = parseAttributeLine(field.value);
    if ('error' in read) {
      this.error.set(read.error);
      this.reveal(() => this.message()?.nativeElement);
      return;
    }
    this.store.apply((model) => addAttribute(model, entityId, read.attribute));
    this.error.set(undefined);
    field.value = '';
    this.reveal(() => field);
  }

  /** Scrolls the panel to what a new attribute put below its visible part. */
  private reveal(element: () => HTMLElement | undefined): void {
    // jsdom does not scroll.
    afterNextRender(() => element()?.scrollIntoView?.({ block: 'nearest' }), {
      injector: this.injector,
    });
  }

  protected setRelationship(id: string, changes: Changes<Relationship>): void {
    this.store.apply((model) => changeRelationship(model, id, changes));
  }

  protected setEnd(id: string, end: (typeof ENDS)[number], entityId: string): void {
    this.setRelationship(id, { [end]: entityId });
  }

  protected setCardinality(r: Relationship, end: 'from' | 'to', value: string): void {
    const cardinality = CARDINALITIES.find((known) => known === value);
    if (cardinality) {
      this.setRelationship(r.id, { cardinality: { ...r.cardinality, [end]: cardinality } });
    }
  }
}
