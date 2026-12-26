import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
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
import type {
  CanvasConnection,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasRelink,
} from '../../canvas/canvas-model';
import { CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { mayRun, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import { accentOf } from '../accent';
import { DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { CardinalityChoice } from './cardinality-choice';
import { CARDINALITY_TEXTS } from './cardinality-texts';
import { copyText, duplicate, pasteText } from './er-clipboard';
import { ADD_BESIDE, DUPLICATE } from './er-shortcuts';
import {
  addEntityBeside,
  addNewEntity,
  moveElements,
  moveRelationshipEnd,
  relate,
  removeElements,
  renameEntity,
} from './er-changes';

interface EntityNode extends CanvasNode {
  readonly source: Entity;
  /** The name as the card shows it, on one line. */
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly marks: number;
  readonly compartments: readonly (readonly AttributeRow[])[];
  readonly accent: string;
}

const RENAME = shortcutById('rename')!;

/** The canvas of an entity-relationship diagram: entities as cards, and their relationships. */
@Component({
  selector: 'cx-er-canvas',
  imports: [Canvas, CanvasNodeTemplate, CardinalityChoice, HxButton],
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
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');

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
      [ADD_BESIDE],
      () => this.canvas().connecting(),
      () => this.addBeside(),
    );
    effect(() => {
      const field = this.nameField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  private readonly layout = computed(() => layoutErDiagram(this.store.model()));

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
        compartments: entityCompartments(e),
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
          .map(({ text, x, y }) => ({ key: 'label', text, position: { x, y } })),
      };
    });
  });

  /** A line that was drawn and waits for its cardinalities. */
  protected readonly drawn = signal<(CanvasLink & { from: string; to: string }) | undefined>(
    undefined,
  );

  protected readonly empty = computed(() => this.store.model().entities.length === 0);

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: ({ ids }) => {
      this.store.apply((model) => removeElements(model, ids));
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
  };

  protected onKey(event: KeyboardEvent): void {
    this.startRename(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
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
    if (id === undefined) return;
    this.added = this.store.model();
    this.selection.set([id]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(id)!);
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.canvas().afterSorted(() => this.renaming.set(id));
    const name = this.nameOf(id);
    this.announce(`${name} added beside ${beside.name}. Type its name, then press Enter.`);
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

  private editName(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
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

  protected onCardinality(cardinality: Cardinalities): void {
    const link = this.drawn();
    this.drawn.set(undefined);
    if (!link) return;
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
