import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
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
  FFlowComponent,
  FFlowModule,
  FMoveNodesEvent,
  FSelectionChangeEvent,
  FZoomDirective,
  provideFFlow,
  withA11y,
} from '@foblex/flow';
import { DocumentView, Selection, Viewport } from '../documents/view-state';
import { CanvasControls } from './canvas-controls';
import { CanvasConnection, CanvasMove, CanvasNode } from './canvas-model';
import { CanvasNodeTemplate } from './canvas-node-template';
import { fitPadding } from './fit-padding';

/**
 * The drawing area: a grid that pans (drag) and zooms (wheel, pinch, toolbar), with the nodes and
 * connections it is given. It fills its parent and knows no kind of diagram.
 *
 * In the injector of a document it keeps zoom, position and selection there, and comes back as it
 * was left.
 *
 * From the keyboard: arrows select, space grabs and drops, delete asks to remove. The canvas changes
 * nothing itself; it says what was moved and what is to be removed.
 */
@Component({
  selector: 'cx-canvas',
  imports: [FFlowModule, NgTemplateOutlet],
  templateUrl: './canvas.html',
  styleUrl: './canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-canvas`.
  encapsulation: ViewEncapsulation.None,
  providers: [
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
  readonly minimap = input(false);
  /** The nodes that were dragged, or moved from the keyboard, and where to. */
  readonly moved = output<readonly CanvasMove[]>();
  /** The ids of the selected nodes, when the user presses delete. */
  readonly removeRequested = output<readonly string[]>();

  protected readonly nodeTemplate = contentChild(CanvasNodeTemplate);
  protected readonly portNodes = computed(() => this.nodes().filter((node) => node.ports));
  protected readonly plainNodes = computed(() => this.nodes().filter((node) => !node.ports));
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
  private readonly rendered = signal(false);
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
    if (this.nodes().length === 0) {
      this.reset(move);
      return;
    }
    this.canvas().fitToScreen(this.padding(), move, true, 1);
  }

  private padding(): { x: number; y: number } {
    const element = this.element.nativeElement;
    const boxes = [...element.querySelectorAll('.f-node')].map((node) =>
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
    else if (this.nodes().length > 0) this.fit(false);
    this.rendered.set(true);
  }

  protected onSelectionChange(event: FSelectionChangeEvent): void {
    this.selected = [...event.nodeIds, ...event.groupIds, ...event.connectionIds];
    this.selection?.set(this.selected);
  }

  protected onMove({ nodes }: FMoveNodesEvent): void {
    this.moved.emit(nodes.map(({ id, position }) => ({ id, position })));
  }

  protected onDelete(): void {
    if (this.selected.length > 0) this.removeRequested.emit(this.selected);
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
    this.flow().select(among(this.nodes()), among(this.connections()), false);
  }
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
