import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  type Attribute,
  type AttributeRow,
  type Cardinalities,
  drawErRelationships,
  ENTITY_CARD,
  type Entity,
  entityCompartments,
  type ErDiagram,
  ER_MARKERS,
  layoutErDiagram,
  marksWidth,
  oneLine,
} from '@gravionlabs/cartouche-er';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import type {
  CanvasConnection,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasOpenLine,
  CanvasRelink,
} from '../../canvas/canvas-model';
import { CanvasNodeTemplate, CanvasLineFieldTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ViewMode } from '../../canvas/view-mode';
import { mayRun, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import { accentOf } from '../../canvas/accent';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import { moveSelection } from '../move-selection';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import { CardinalityChoice } from './cardinality-choice';
import { CARDINALITY_TEXTS } from './cardinality-texts';
import { copyText, duplicate, pasteText } from './er-clipboard';
import { ADD_ATTRIBUTE, ADD_BESIDE, DUPLICATE, EDIT_LABEL, MOVE_SELECTION } from './er-shortcuts';
import {
  addAttributeLine,
  addEntityAt,
  addEntityBeside,
  addNewEntity,
  attributeLine,
  changeAttributeLine,
  moveElements,
  moveRelationshipEnd,
  relate,
  removeElements,
  renameEntity,
  changeLabel,
} from './er-changes';

interface EntityNode extends CanvasNode {
  readonly source: Entity;
  /** The name as the card shows it, on one line. */
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly marks: number;
  readonly compartments: readonly (readonly CardRow[])[];
  readonly accent: string;
}

/** A row of a card with the attribute it shows. */
interface CardRow extends AttributeRow {
  readonly index: number;
  readonly attribute: Attribute;
  /** The attribute as the line it is typed as. */
  readonly line: string;
}

/** The attribute whose line is being typed on its card. */
interface Editing {
  readonly entityId: string;
  readonly index: number;
  readonly original: Attribute;
  /** Started with a key: the focus goes back to the row afterwards. */
  readonly byKey: boolean;
}

/** The rows of a card, those of the key first, each with its place among the attributes. */
function cardRows(entity: Entity): readonly (readonly CardRow[])[] {
  const all = entity.attributes.map((attribute, index) => ({
    attribute,
    index,
  }));
  const parts = [
    all.filter(({ attribute }) => attribute.key),
    all.filter(({ attribute }) => !attribute.key),
  ].filter((part) => part.length > 0);
  return entityCompartments(entity).map((rows, part) =>
    rows.map((row, i) => {
      const { attribute, index } = parts[part]![i]!;
      return { ...row, attribute, index, line: attributeLine(attribute) };
    }),
  );
}

let canvases = 0;

const RENAME = shortcutById('rename')!;

/** The canvas of an entity-relationship diagram: entities as cards, and their relationships. */
@Component({
  selector: 'cx-er-canvas',
  imports: [
    Canvas,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    CardinalityChoice,
    HxButton,
    RenameField,
  ],
  templateUrl: './er-canvas.html',
  styleUrl: './er-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-er-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class ErCanvas {
  private readonly store = inject<DocumentStore<ErDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly grid = inject(GridPreference);
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');
  private readonly lineField = viewChild<ElementRef<HTMLInputElement>>('lineField');
  private readonly addField = viewChild<ElementRef<HTMLInputElement>>('addField');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly viewMode = inject(ViewMode);

  /** Attributes can be added and edited: not in view mode and not while locked. */
  protected readonly editable = computed(() => !this.store.locked() && !this.viewMode.on());

  /** The entity that has the bar to add to it, and whose attributes take the focus. */
  protected readonly barEntity = computed(() => {
    const [id, ...more] = this.selection.ids();
    return more.length === 0 && this.editable() ? id : undefined;
  });

  protected readonly editing = signal<Editing | undefined>(undefined);
  /** The entity a new attribute is being typed for; the empty field is no part of the document. */
  protected readonly adding = signal<string | undefined>(undefined);
  /** Why the typed line cannot be read. */
  protected readonly lineError = signal<string | undefined>(undefined);
  protected readonly errorId = `cx-er-line-error-${++canvases}`;

  protected readonly card = ENTITY_CARD;

  /** The entity whose name is being typed on the canvas. */
  protected readonly renaming = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** The model right after an entity was added by key: its name then belongs to the same step. */
  private added: ErDiagram | undefined;

  constructor() {
    onDiagramKeys(
      [ADD_BESIDE, ADD_ATTRIBUTE, MOVE_SELECTION],
      () => this.canvas().connecting(),
      (shortcut, event) => {
        if (shortcut === ADD_BESIDE) this.addBeside();
        else if (shortcut === MOVE_SELECTION) this.moveSelected(event.key);
        else this.addToSelected();
      },
    );
    const onTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') this.tabIntoCard(event);
    };
    this.document.addEventListener('keydown', onTab, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onTab, true));
    effect(() => {
      const field = this.nameField()?.nativeElement ?? this.lineField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
    effect(() => this.addField()?.nativeElement.focus({ preventScroll: true }));
    // A field does not come back when editing is possible again.
    effect(() => {
      if (this.editable()) return;
      this.editing.set(undefined);
      this.endAdding();
    });
  }

  protected readonly layout = computed(() => layoutErDiagram(this.store.model()));

  protected readonly nodes = computed<readonly EntityNode[]>(() => {
    const { elements } = this.layout();
    return this.store.model().entities.map((e) => {
      const { x, y, width, height } = elements.get(e.id)!;
      return {
        id: e.id,
        position: { x, y },
        label: `Entity ${e.name}`,
        source: e,
        name: oneLine(e.name),
        width,
        height,
        marks: marksWidth(e),
        compartments: cardRows(e),
        accent: accentOf(e.color),
      };
    });
  });

  protected readonly markers = ER_MARKERS;

  /** The relationships as the SVG draws them: the same lines, signs and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const diagram = this.store.model();
    const { relationships, texts } = drawErRelationships(diagram, this.layout());
    const names = new Map(diagram.entities.map((e) => [e.id, e.name]));
    return relationships.map(({ relationship, points }) => {
      const { id, from, to, cardinality, identifying, label } = relationship;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        dashed: !identifying,
        startMarker: `${cardinality.from}-start`,
        endMarker: `${cardinality.to}-end`,
        label: [
          `${identifying ? 'Identifying relationship' : 'Relationship'} from ` +
            `${names.get(from)} (${CARDINALITY_TEXTS[cardinality.from]}) to ` +
            `${names.get(to)} (${CARDINALITY_TEXTS[cardinality.to]})`,
          label && oneLine(label),
        ]
          .filter(Boolean)
          .join(', '),
        texts: texts
          .filter((text) => text.relationshipId === id)
          .map(({ text, x, y }) => ({
            key: 'label',
            text,
            position: { x, y },
          })),
      };
    });
  });

  /** The label of a relationship, edited on its line. */
  protected readonly labeling = new LineTextInPlace<ErDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
    key: 'label',
    name: 'Label',
    shortcut: EDIT_LABEL,
    textOf: (model, id) => {
      const relationship = model.relationships.find((r) => r.id === id);
      return relationship && (relationship.label ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: changeLabel,
  });

  /** A line that was drawn, or let go on the empty canvas, and waits for its cardinalities. */
  protected readonly drawn = signal<
    ((CanvasLink | CanvasOpenLine) & { from: string; to: string }) | undefined
  >(undefined);

  protected readonly empty = computed(() => this.store.model().entities.length === 0);

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: (copied) => {
      cutFrom(this.store, copied, (model) => removeElements(model, copied.ids));
      this.selection.clear();
    },
    paste: (text) => pasteText(this.store, text, this.canvas().viewMiddle()),
    duplicate: () => {
      this.added = undefined;
      return duplicate(this.store, this.selection.ids());
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.announce(message),
  });

  protected readonly menu = {
    clipboard: this.clipboard,
    canRename: (id: string) => {
      return this.store.model().entities.some((e) => e.id === id);
    },
    rename: (id: string) => {
      if (!this.store.locked()) this.editName(id);
    },
    nameAdded: (id: string) => this.openName(id),
  };

  protected onKey(event: KeyboardEvent): void {
    this.startRename(event);
    this.labeling.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: ({ entities }) => entities,
      rects: (diagram) => layoutErDiagram(diagram).elements,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: ({ id }) => this.nameOf(id),
      things: 'entities',
      reveal: (rect) => this.canvas().reveal(rect, false),
      announce: (message) => this.announce(message),
    });
  }

  private addBeside(): void {
    const [selected, ...more] = this.selection.ids();
    const beside = this.store.model().entities.find((e) => e.id === selected);
    if (!beside || more.length > 0) return;
    let id: string | undefined;
    this.store.apply((model) => {
      const result = addEntityBeside(model, beside.id);
      id = result.id;
      return result.diagram;
    });
    if (id !== undefined) this.nameAdded(id, `added beside ${beside.name}`);
  }

  /** Selects, shows and tells of an entity that was just added, and names it in the same step. */
  private nameAdded(id: string, told: string): void {
    this.selection.set([id]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(id)!);
    this.openName(id);
    this.announce(`${this.nameOf(id)} ${told}. Type its name, then press Enter.`);
  }

  private startRename(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0) return;
    if (!this.store.model().entities.some((e) => e.id === id)) return;
    event.preventDefault();
    this.editName(id);
  }

  /** A double click on a name does what F2 does to the selection. */
  protected renameAt(event: MouseEvent, id: string): void {
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.store.locked() || !this.canvas().doubleClicked()) return;
    this.selection.set([id]);
    this.editName(id);
  }

  /** Whether the field stands for this row; not once the model says something else there. */
  protected isEditing(entityId: string, row: CardRow): boolean {
    const line = this.editing();
    return (
      this.editable() &&
      line?.entityId === entityId &&
      line.index === row.index &&
      line.original === row.attribute
    );
  }

  /** A double click on an attribute opens a field with its line. */
  protected editAt(event: MouseEvent, entityId: string, row: CardRow): void {
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!this.canvas().doubleClicked()) return;
    this.edit(entityId, row, false);
  }

  /** A screen reader presses a row as a button, which is a click without a pointer. */
  protected pressRow(event: MouseEvent, entityId: string, row: CardRow): void {
    if (event.detail === 0) this.edit(entityId, row, true);
  }

  private edit(entityId: string, { index, attribute }: CardRow, byKey: boolean): void {
    if (!this.editable()) return;
    this.selection.set([entityId]);
    this.canvas().reveal(this.layout().elements.get(entityId)!, false);
    this.lineError.set(undefined);
    this.editing.set({ entityId, index, original: attribute, byKey });
  }

  /** The keys of a focused row: Enter, Space and F2 edit it, the arrows go to the next one. */
  protected onRowKey(event: KeyboardEvent, entityId: string, row: CardRow): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const { key } = event;
    const edits = key === 'Enter' || key === ' ' || key === 'F2';
    if (!edits && key !== 'Escape' && !key.startsWith('Arrow')) return;
    // Neither the diagram nor the rename of the entity.
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as HTMLElement;
    if (edits) {
      if (!event.repeat) this.edit(entityId, row, true);
    } else if (key === 'Escape') {
      target.closest<HTMLElement>('f-flow')?.focus({ preventScroll: true });
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      const rows = [...target.closest('.entity-card')!.querySelectorAll<HTMLElement>('.row')];
      const next = rows[rows.indexOf(target) + (key === 'ArrowUp' ? -1 : 1)];
      next?.focus({ preventScroll: true });
    }
  }

  /** Enter keeps the line, Escape does not. */
  protected onLineKey(event: KeyboardEvent): void {
    const field = event.target as HTMLInputElement;
    // Save and Open go on to the editor, with the line as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.confirmLine(field.value);
      return;
    }
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // An input method uses these keys itself.
    if (event.isComposing) return;
    const line = this.editing();
    if (!line) return;
    event.preventDefault();
    const flow = field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') {
      if (!this.confirmLine(field.value)) return;
    } else {
      this.editing.set(undefined);
      this.announce('Attribute kept');
    }
    if (line.byKey) this.focusRow(line, flow);
    else flow?.focus({ preventScroll: true });
  }

  private focusRow({ entityId, index }: Editing, flow: HTMLElement | null): void {
    afterNextRender(
      () => {
        const row = this.element.querySelector<HTMLElement>(
          `[data-cx-id="${CSS.escape(entityId)}"] [data-attribute="${index}"]`,
        );
        (row ?? flow)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** As {@link confirmLine}, but the field stays; a line that cannot be read changes nothing. */
  protected previewLine(text: string): void {
    const line = this.editing();
    if (line) this.applyLine(line, text);
  }

  /** Leaving the field keeps what can be read, else the old line. */
  protected leaveLine(entityId: string, index: number, text: string): void {
    const line = this.editing();
    // Not for a field that is gone because another row is edited now.
    if (line?.entityId !== entityId || line.index !== index || !this.editable()) return;
    if (this.confirmLine(text)) return;
    this.editing.set(undefined);
    // The error goes with the field; a new one may be open already.
    this.lineError.set(undefined);
    this.announce('Attribute kept');
  }

  /** Whether the line was taken; else the field stays and shows why. */
  private confirmLine(text: string): boolean {
    const line = this.editing();
    if (!line) return true;
    const before = this.store.model();
    const error = this.applyLine(line, text);
    this.lineError.set(error);
    if (error !== undefined) return false;
    this.editing.set(undefined);
    if (this.store.model() !== before) {
      this.announce(`Attribute ${text.trim() ? 'changed' : 'removed'}`);
    }
    return true;
  }

  /** Why the text cannot be read; nothing when it was applied. */
  private applyLine({ entityId, index, original }: Editing, text: string): string | undefined {
    let error: string | undefined;
    this.store.apply((model) => {
      const change = changeAttributeLine(model, entityId, index, original, text);
      if (!('error' in change)) return change.diagram;
      error = change.error;
      return model;
    });
    return error;
  }

  private addToSelected(): void {
    const [id, ...more] = this.selection.ids();
    if (more.length === 0 && this.store.model().entities.some((e) => e.id === id)) {
      this.startAdd(id!);
    }
  }

  /** Opens an empty field at the end of a card. */
  protected startAdd(entityId: string): void {
    if (!this.editable()) return;
    if (this.adding() === entityId) {
      this.addField()?.nativeElement.focus({ preventScroll: true });
      return;
    }
    this.lineError.set(undefined);
    this.canvas().reveal(this.layout().elements.get(entityId)!, false);
    this.adding.set(entityId);
  }

  /** Enter adds and goes on, on an empty field it ends; so does Escape. */
  protected onAddKey(event: KeyboardEvent): void {
    const field = event.target as HTMLInputElement;
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.takeAdded(field);
      return;
    }
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    if (event.isComposing) return;
    event.preventDefault();
    if (event.key === 'Enter' && field.value.trim()) {
      this.takeAdded(field);
      return;
    }
    const flow = field.closest<HTMLElement>('f-flow');
    this.endAdding();
    flow?.focus({ preventScroll: true });
  }

  /** As {@link takeAdded}, but the field stays as it is. */
  protected previewAdd(text: string): void {
    const entityId = this.adding();
    if (entityId === undefined) return;
    this.store.apply((model) => {
      const added = addAttributeLine(model, entityId, text);
      return 'error' in added ? model : added.diagram;
    });
  }

  /** Leaving the field adds what can be read; the rest is dropped. */
  protected leaveAdd(entityId: string, field: HTMLInputElement): void {
    if (this.adding() !== entityId || !this.editable()) return;
    this.takeAdded(field);
    this.endAdding();
  }

  private endAdding(): void {
    this.adding.set(undefined);
    this.lineError.set(undefined);
  }

  /** Adds the typed line as one step and empties the field; one that cannot be read stays. */
  private takeAdded(field: HTMLInputElement): void {
    const entityId = this.adding();
    if (entityId === undefined || !field.value.trim()) return;
    let result: ReturnType<typeof addAttributeLine> | undefined;
    const before = this.store.model();
    this.store.apply((model) => {
      result = addAttributeLine(model, entityId, field.value);
      return 'error' in result ? model : result.diagram;
    });
    // Locked: nothing was tried.
    if (!result) return;
    if ('error' in result) {
      this.lineError.set(result.error);
      return;
    }
    this.lineError.set(undefined);
    field.value = '';
    if (this.store.model() === before) return;
    const added = this.store
      .model()
      .entities.find((e) => e.id === entityId)!
      .attributes.at(-1)!;
    this.announce(`Attribute ${added.name} added to ${this.nameOf(entityId)}`);
    this.canvas().revealWhenDrawn(this.layout().elements.get(entityId)!);
  }

  /** Tab from the diagram goes into the selected card first: to its attributes, then its bar. */
  private tabIntoCard(event: KeyboardEvent): void {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (!target.matches('f-flow') || !this.element.contains(target)) return;
    if (this.canvas().connecting()) return;
    const first =
      target.querySelector<HTMLElement>('.row[tabindex]') ??
      target.querySelector<HTMLElement>('.attribute-bar button');
    if (!first) return;
    event.preventDefault();
    first.focus({ preventScroll: true });
  }

  /** A press on the bar neither drags the card nor takes the focus from an open field. */
  protected keep(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  /** The keys of the button belong to it, not to the diagram. */
  protected onBarKey(event: KeyboardEvent): void {
    const { key } = event;
    if (!['Enter', ' ', 'Escape'].includes(key) && !key.startsWith('Arrow')) return;
    event.stopPropagation();
    if (key === 'Escape') {
      event.preventDefault();
      (event.target as HTMLElement).closest<HTMLElement>('f-flow')?.focus({ preventScroll: true });
    }
  }

  private editName(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
  }

  /** Shows the field of an element that was just added, so that naming it is part of adding it. */
  private openName(id: string): void {
    this.added = this.store.model();
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.canvas().afterSorted(() => this.renaming.set(id));
  }

  private nameOf(id: string): string {
    return this.store.model().entities.find((e) => e.id === id)?.name ?? '';
  }

  private announce(message: string): void {
    this.spoken.announce(message);
  }

  /** Enter and leaving the field keep the name, Escape does not. */
  protected onRenameKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLInputElement;
    // Save and Open go on to the editor, with the name as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.rename(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    const back = field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') this.rename(id, field.value);
    else {
      this.renaming.set(undefined);
      this.added = undefined;
      this.announce(`Name kept: ${this.nameOf(id)}`);
    }
    back?.focus({ preventScroll: true });
  }

  /** As {@link rename}, but the field stays. */
  protected previewRename(id: string, name: string): void {
    this.store.apply((model) => renameEntity(model, id, name));
  }

  protected rename(id: string, name: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    const change = (model: ErDiagram) => renameEntity(model, id, name);
    // Only while nothing else has happened since the entity was added.
    if (this.added === this.store.model()) this.store.amend(change);
    else this.store.apply(change);
    this.added = undefined;
    this.announce(`Named ${this.nameOf(id)}`);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => moveElements(model, moves));
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected onConnect(link: CanvasLink): void {
    const from = this.nameOf(link.sourceId);
    const to = this.nameOf(link.targetId);
    if (from && to) this.drawn.set({ ...link, from, to });
  }

  /** A relationship let go on the empty canvas: asks the cardinalities, then adds an entity there. */
  protected onLineLetGo(line: CanvasOpenLine): void {
    const from = this.nameOf(line.sourceId);
    if (from && !this.unchangeable()) this.drawn.set({ ...line, from, to: 'the new entity' });
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.store.locked();
  }

  protected onCardinality(cardinality: Cardinalities): void {
    const link = this.drawn();
    this.drawn.set(undefined);
    if (!link) return;
    if ('at' in link) {
      this.addAt(link, cardinality);
      return;
    }
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link, cardinality);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.announce(`Relationship from ${link.from} to ${link.to} added`);
  }

  private addAt(line: CanvasOpenLine & { from: string }, cardinality: Cardinalities): void {
    // Also what has changed while the dialog was open.
    if (this.unchangeable()) return;
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addEntityAt(model, { ...line, cardinality, gap });
      added = result.id;
      return result.diagram;
    });
    if (added !== undefined) this.nameAdded(added, `added after ${line.from}`);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.announce('No relationship added');
  }

  protected onRelinked(change: CanvasRelink): void {
    this.store.apply((model) => moveRelationshipEnd(model, change));
  }

  protected addEntity(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewEntity(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
  }
}
