import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  contentChild,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  EFConnectionBehavior,
  EFConnectionType,
  EFMarkerType,
  FCanvasComponent,
  FDeleteSelectedEvent,
  FFlowComponent,
  FFlowModule,
  FMoveNodesEvent,
  FSelectionChangeEvent,
  FZoomDirective,
  provideFFlow,
  withA11y,
} from '@foblex/flow';
import type { Rect } from '@gravionlabs/cartouche-format';
import { DocumentFindings } from '../documents/findings';
import { DocumentView, Selection, Viewport } from '../documents/view-state';
import { CanvasControls } from './canvas-controls';
import { CanvasConnection, CanvasGroup, CanvasMove, CanvasNode } from './canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from './canvas-node-template';
import { fitPadding } from './fit-padding';

/**
 * The drawing area: a grid that pans (drag) and zooms (wheel, pinch, toolbar), with the nodes and
 * connections it is given. It fills its parent and knows no kind of diagram. Nodes and groups can
 * be dragged and, with the keyboard, reached, grabbed (Space) and moved; it only reports the move.
 *
 * In the injector of a document it keeps zoom, position and selection there, and comes back as it
 * was left. It marks the elements the document has findings about.
 *
 * The canvas changes nothing itself; it says what was moved and what is to be removed.
 */
@Component({
  selector: 'cx-canvas',
  imports: [FFlowModule, NgTemplateOutlet],
  templateUrl: './canvas.html',
  styleUrl: './canvas.css',
  host: { '(document:pointerup)': 'attach()', '(document:pointercancel)': 'attach()' },
  // The styles reach the elements f-flow draws; every rule starts with `cx-canvas`.
  encapsulation: ViewEncapsulation.None,
  providers: [
    // Arrows, Space to move, Delete and select all; off in f-flow unless asked for.
    // Zoom keys are those of the toolbar. Connecting from the keyboard is for kinds that offer it.
    provideFFlow(
      withA11y({
        coarseMoveStep: 50,
        keys: { zoomIn: [], zoomOut: [], zoomReset: [], connect: [] },
      }),
    ),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Canvas implements OnDestroy {
  readonly nodes = input<readonly CanvasNode[]>([]);
  readonly connections = input<readonly CanvasConnection[]>([]);
  readonly groups = input<readonly CanvasGroup[]>([]);
  /** The name of the drawing area for screen readers. */
  readonly label = input('Diagram');

  /** Nodes and groups were dragged or moved with the keyboard, all of one gesture at once. */
  readonly moved = output<readonly CanvasMove[]>();
  /** The delete key was pressed; the ids of the selected elements. */
  readonly deleteRequested = output<readonly string[]>();

  protected readonly nodeTemplate = contentChild(CanvasNodeTemplate);
  protected readonly groupTemplate = contentChild(CanvasGroupTemplate);
  protected readonly portNodes = computed(() => this.nodes().filter((node) => node.ports));
  protected readonly plainNodes = computed(() => this.nodes().filter((node) => !node.ports));
  /** Connections are not drawn by dragging yet; a drag on a node moves it. */
  protected readonly noNewConnection = () => false;
  protected readonly floating = EFConnectionBehavior.FLOATING;
  /** The centre of a port, whatever size the theme gives a connector. */
  protected readonly fixed = EFConnectionBehavior.FIXED_CENTER;
  protected readonly end = EFMarkerType.END;
  protected readonly types = {
    straight: EFConnectionType.STRAIGHT,
    segment: EFConnectionType.SEGMENT,
  };

  private readonly canvas = viewChild.required(FCanvasComponent);
  private readonly zoom = viewChild.required(FZoomDirective);
  private readonly flow = viewChild.required(FFlowComponent);

  private readonly view = inject(DocumentView, { optional: true });
  private readonly selection = inject(Selection, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly controls = inject(CanvasControls, { optional: true });
  private readonly findings = inject(DocumentFindings, { optional: true });
  private readonly changes = inject(ChangeDetectorRef);
  private readonly rendered = signal(false);
  /** The nodes f-flow does not know to be in their group while a pointer is down on a node. */
  protected readonly detached = signal<ReadonlySet<string>>(new Set());
  /** Set while a pointer is down on a group, whose focus is then not a choice by keyboard. */
  protected pointerOnGroup = false;
  /** The selection the flow shows, as far as the canvas knows. */
  private selected: readonly string[] = [];

  constructor() {
    // After the render: the frame has read the signal by the time the canvas is made.
    afterNextRender(() => this.controls?.register(this));
    // Shows a selection that was made elsewhere, or that was left here before.
    effect(() => {
      const ids = this.selection?.ids();
      if (ids && this.rendered()) this.select(ids);
    });
  }

  ngOnDestroy(): void {
    this.controls?.unregister(this);
    // A canvas that never drew has nothing worth keeping.
    if (!this.view || !this.rendered()) return;
    const { position, scaledPosition, scale } = this.canvas().transform;
    this.view.viewport = {
      position: { x: position.x + scaledPosition.x, y: position.y + scaledPosition.y },
      scale,
    };
  }

  zoomIn(): void {
    this.zoom().zoomIn();
  }

  zoomOut(): void {
    this.zoom().zoomOut();
  }

  /** Shows the whole diagram, at most at 100 %. Without nodes it goes back to the start view. */
  fit(animated = true): void {
    const move = animated && !prefersReducedMotion();
    if (this.isEmpty()) {
      this.reset(move);
      return;
    }
    this.canvas().fitToScreen(this.padding(), move, true, 1);
  }

  /** Centers an element, given in canvas coordinates, unless all of it is in view already. */
  reveal(rect: Rect, animated = true): void {
    const canvas = this.canvas();
    const view = this.element.nativeElement.getBoundingClientRect();
    const { position, scaledPosition } = canvas.transform;
    const scale = canvas.getScale();
    const left = position.x + scaledPosition.x + rect.x * scale;
    const top = position.y + scaledPosition.y + rect.y * scale;
    if (
      left >= 0 &&
      top >= 0 &&
      left + rect.width * scale <= view.width &&
      top + rect.height * scale <= view.height
    ) {
      return;
    }
    canvas.transform.position = {
      x: view.width / 2 - (rect.x + rect.width / 2) * scale,
      y: view.height / 2 - (rect.y + rect.height / 2) * scale,
    };
    canvas.transform.scaledPosition = { x: 0, y: 0 };
    if (animated && !prefersReducedMotion()) canvas.redrawWithAnimation();
    else canvas.redraw();
    canvas.emitCanvasChangeEvent();
  }

  protected severityOf(id: string): string | null {
    return this.findings?.marks().get(id)?.severity ?? null;
  }

  /** The name of an element for screen readers, with what was found about it. */
  protected labelOf({ id, label }: { readonly id: string; readonly label?: string }) {
    const found = this.findings?.marks().get(id)?.summary;
    return found ? [label, found].filter(Boolean).join(', ') : label;
  }

  /** Fits once nodes that were just added have been drawn and measured, two frames on. */
  fitWhenDrawn(): void {
    requestAnimationFrame(() => requestAnimationFrame(() => this.fit(false)));
  }

  private padding(): { x: number; y: number } {
    const element = this.element.nativeElement;
    const boxes = [...element.querySelectorAll('.f-node, .f-group')].map((node) =>
      node.getBoundingClientRect(),
    );
    const span = (from: number[], to: number[]) =>
      (Math.max(...to) - Math.min(...from)) / this.canvas().getScale();
    return fitPadding(element.getBoundingClientRect(), {
      width: span(
        boxes.map((box) => box.left),
        boxes.map((box) => box.right),
      ),
      height: span(
        boxes.map((box) => box.top),
        boxes.map((box) => box.bottom),
      ),
    });
  }

  /** 100 % at the origin. The reset of f-flow does nothing without nodes. */
  private reset(animated: boolean): void {
    const canvas = this.canvas();
    canvas.resetScale();
    canvas.transform.position = { x: 0, y: 0 };
    if (animated) canvas.redrawWithAnimation();
    else canvas.redraw();
    canvas.emitCanvasChangeEvent();
  }

  protected onRendered(): void {
    const viewport = this.view?.viewport;
    if (viewport) this.restore(viewport);
    else if (!this.isEmpty()) this.fit(false);
    this.rendered.set(true);
  }

  protected onSelectionChange(event: FSelectionChangeEvent): void {
    this.selected = [...event.nodeIds, ...event.groupIds, ...event.connectionIds];
    this.selection?.set(this.selected);
  }

  protected isEmpty(): boolean {
    return this.nodes().length === 0 && this.groups().length === 0;
  }

  /**
   * f-flow keeps the drag of a node inside the box of its group, so a press on a node takes the
   * nodes out of their groups, except those of a group that is dragged along. A drag of a group
   * finds them in it, so they move with it.
   *
   * f-flow reads the parent at `mousedown`, which follows at once: the change is drawn here.
   */
  protected onNodePointerDown(id: string, event: PointerEvent): void {
    const along = this.selected.includes(id) || event.ctrlKey || event.metaKey || event.shiftKey;
    const stays = (parentId: string) => along && this.selected.includes(parentId);
    this.detached.set(
      new Set(
        this.nodes()
          .filter(({ parentId }) => parentId !== undefined && !stays(parentId))
          .map((node) => node.id),
      ),
    );
    this.changes.detectChanges();
  }

  protected attach(): void {
    if (this.detached().size > 0) this.detached.set(new Set());
  }

  protected onMove(event: FMoveNodesEvent): void {
    this.moved.emit(event.nodes);
  }

  /** The arrows of f-flow pass groups by, so each is a tab stop, and reaching one selects it. */
  protected onGroupFocus(id: string): void {
    if (this.pointerOnGroup || this.selected.includes(id)) return;
    this.flow().select([id], [], false);
    this.selected = [id];
    this.selection?.set([id]);
  }

  protected onDelete(event: FDeleteSelectedEvent): void {
    this.deleteRequested.emit([...event.nodeIds, ...event.groupIds, ...event.connectionIds]);
  }

  private restore({ position, scale }: Viewport): void {
    const canvas = this.canvas();
    canvas.transform.position = { ...position };
    canvas.transform.scaledPosition = { x: 0, y: 0 };
    canvas.transform.scale = scale;
    canvas.redraw();
  }

  private select(ids: readonly string[]): void {
    if (ids.length === this.selected.length && ids.every((id, i) => id === this.selected[i]))
      return;
    this.selected = ids;
    const among = (elements: readonly { readonly id: string }[]) =>
      elements.map((element) => element.id).filter((id) => ids.includes(id));
    this.flow().select(
      among([...this.groups(), ...this.nodes()]),
      among(this.connections()),
      false,
    );
  }
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
