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
import { NgTemplateOutlet } from '@angular/common';
import {
  ACTIVITY_CARD,
  type ActivityDiagram,
  type ActivityNode,
  CLASS_MARKERS,
  drawActivityFlows,
  flowText,
  layoutActivityDiagram,
  mayHaveActivityName,
} from '@gravionlabs/cartouche-uml';
import type { Rect } from '@gravionlabs/cartouche-format';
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
import { announcer } from '../diagram-keys';
import {
  addNewNode,
  moveElements,
  moveFlowEnd,
  refusal,
  relate,
  removeElements,
  renameNode,
} from './activity-changes';
import { nodeLabel, nodeName } from './activity-texts';

interface ActivityCanvasNode extends CanvasNode {
  readonly source: ActivityNode;
  readonly width: number;
  readonly height: number;
  /** The rows of the name, as the SVG shows them. */
  readonly name: string;
  /** Only for a node with a color of its own. */
  readonly accent: string | undefined;
  /** Where the name of a decision stands, from the top left corner of its diamond. */
  readonly nameBox: Rect;
}

const RENAME = shortcutById('rename')!;

/** The least width of the field for the name of a decision. */
const NAME_FIELD = 96;

/** The canvas of an activity diagram. */
@Component({
  selector: 'cx-activity-canvas',
  imports: [Canvas, CanvasNodeTemplate, HxButton, NgTemplateOutlet],
  templateUrl: './activity-canvas.html',
  styleUrl: './activity-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-activity-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
})
export class ActivityCanvas {
  private readonly store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly nameField = viewChild<ElementRef<HTMLTextAreaElement>>('nameField');

  protected readonly card = ACTIVITY_CARD;

  /** The node whose name is being typed on the canvas. */
  protected readonly renaming = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  constructor() {
    effect(() => {
      const field = this.nameField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  private readonly layout = computed(() => layoutActivityDiagram(this.store.model()));
  private readonly drawing = computed(() => drawActivityFlows(this.store.model(), this.layout()));

  protected readonly nodes = computed<readonly ActivityCanvasNode[]>(() => {
    const { elements } = this.layout();
    const names = new Map(this.drawing().names.map((name) => [name.elementId, name.box]));
    return this.store.model().nodes.map((node) => {
      const { x, y, width, height } = elements.get(node.id)!;
      const box = names.get(node.id);
      return {
        source: node,
        id: node.id,
        position: { x, y },
        label: nodeLabel(node),
        width,
        height,
        name: node.name ?? '',
        accent: node.color === undefined ? undefined : accentOf(node.color),
        // A decision without a name gets its field to the right.
        nameBox: box
          ? { x: box.x - x, y: box.y - y, width: box.width, height: box.height }
          : { x: width, y: (height - ACTIVITY_CARD.line) / 2, width: 0, height: 0 },
      };
    });
  });

  protected readonly fieldWidth = (box: Rect): number => Math.max(NAME_FIELD, box.width + 16);

  protected readonly markers = { arrow: CLASS_MARKERS.arrow };

  /** The flows as the SVG draws them: the same lines and guards in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const names = new Map(this.store.model().nodes.map((n) => [n.id, nodeName(n)]));
    const { flows, guards } = this.drawing();
    return flows.map(({ flow, points }) => {
      const { id, from, to } = flow;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        endMarker: 'arrow',
        label: [
          `Flow from ${names.get(from)} to ${names.get(to)}`,
          flowText(flow).replace(/\s*\n\s*/g, ' '),
        ]
          .filter(Boolean)
          .join(', '),
        texts: guards
          .filter((text) => text.elementId === id)
          .map(({ text, x, y }) => ({ key: 'guard', text, position: { x, y } })),
      };
    });
  });

  protected readonly empty = computed(() => this.store.model().nodes.length === 0);

  protected onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !this.mayRename(id)) return;
    event.preventDefault();
    this.editName(id);
  }

  /** A double click on a node does what F2 does to the selection. */
  protected renameAt(event: MouseEvent, id: string): void {
    // f-flow would zoom in.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.store.locked() || !this.mayRename(id) || !this.canvas().doubleClicked()) return;
    this.selection.set([id]);
    this.editName(id);
  }

  private editName(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
  }

  private nodeOf(id: string): ActivityNode | undefined {
    return this.store.model().nodes.find((n) => n.id === id);
  }

  private mayRename(id: string): boolean {
    const node = this.nodeOf(id);
    return !!node && mayHaveActivityName(node.type);
  }

  private nameOf(id: string): string {
    const node = this.nodeOf(id);
    return node ? nodeName(node) : '';
  }

  private announce(message: string): void {
    this.spoken.announce(message);
  }

  /** Enter and leaving the field keep the name, Escape does not; Shift+Enter breaks the line. */
  protected onRenameKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLTextAreaElement;
    // Save and Open go on to the editor, with the name as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.rename(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
    event.preventDefault();
    const back = field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') this.rename(id, field.value);
    else {
      this.renaming.set(undefined);
      this.announce(`Name kept: ${this.nameOf(id)}`);
    }
    back?.focus({ preventScroll: true });
  }

  /** As {@link rename}, but the field stays. */
  protected previewRename(id: string, name: string): void {
    this.store.apply((model) => renameNode(model, id, name));
  }

  protected rename(id: string, name: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    this.store.apply((model) => renameNode(model, id, name));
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
    if (this.store.locked()) return;
    const ends = `from ${this.nameOf(link.sourceId)} to ${this.nameOf(link.targetId)}`;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) {
      this.announce(`No flow ${ends}: ${refusal(this.store.model(), link)}`);
      return;
    }
    this.selection.set([added]);
    this.announce(`Flow ${ends} added`);
  }

  protected onRelinked(change: CanvasRelink): void {
    const model = this.store.model();
    const flow = model.flows.find(({ id }) => id === change.id);
    if (!flow || this.store.locked()) return;
    // Only an end that was moved is refused; a flow of a file may be wrong at the other one.
    const reason = refusal(model, {
      ...(change.sourceId === flow.from ? {} : { sourceId: change.sourceId }),
      ...(change.targetId === flow.to ? {} : { targetId: change.targetId }),
    });
    const ends = `from ${this.nameOf(change.sourceId)} to ${this.nameOf(change.targetId)}`;
    if (reason) {
      this.announce(`No flow ${ends}: ${reason}`);
      return;
    }
    this.store.apply((current) => moveFlowEnd(current, change));
    this.announce(`Flow now ${ends}`);
  }

  protected addAction(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewNode(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
  }
}
