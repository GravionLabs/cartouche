import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  effect,
  inject,
  input,
  OnDestroy,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  EFConnectionBehavior,
  FCanvasComponent,
  FFlowComponent,
  FFlowModule,
  FSelectionChangeEvent,
  FZoomDirective,
} from '@foblex/flow';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentView, Selection, Viewport } from '../documents/view-state';
import { CanvasConnection, CanvasNode } from './canvas-model';
import { CanvasNodeTemplate } from './canvas-node-template';

/** Free space around the diagram after a fit, in px. */
const FIT_PADDING = { x: 40, y: 40 };

/**
 * The drawing area: a grid that pans (drag) and zooms (wheel, pinch, buttons), with the nodes and
 * connections it is given. It fills its parent and knows no kind of diagram.
 *
 * In the injector of a document it keeps zoom, position and selection there, and comes back as it
 * was left.
 */
@Component({
  selector: 'cx-canvas',
  imports: [FFlowModule, HxButton, NgTemplateOutlet],
  templateUrl: './canvas.html',
  styleUrl: './canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Canvas implements OnDestroy {
  readonly nodes = input<readonly CanvasNode[]>([]);
  readonly connections = input<readonly CanvasConnection[]>([]);

  protected readonly nodeTemplate = contentChild(CanvasNodeTemplate);
  protected readonly behavior = EFConnectionBehavior.FLOATING;

  private readonly canvas = viewChild.required(FCanvasComponent);
  private readonly zoom = viewChild.required(FZoomDirective);
  private readonly flow = viewChild.required(FFlowComponent);

  private readonly view = inject(DocumentView, { optional: true });
  private readonly selection = inject(Selection, { optional: true });
  private readonly rendered = signal(false);
  /** The selection the flow shows, as far as the canvas knows. */
  private selected: readonly string[] = [];

  constructor() {
    // Shows a selection that was made elsewhere, or that was left here before.
    effect(() => {
      const ids = this.selection?.ids();
      if (ids && this.rendered()) this.select(ids);
    });
  }

  ngOnDestroy(): void {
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
    this.canvas().fitToScreen(FIT_PADDING, move, true, 1);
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
