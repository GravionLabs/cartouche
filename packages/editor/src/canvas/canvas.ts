import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  input,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { EFConnectionBehavior, FCanvasComponent, FFlowModule, FZoomDirective } from '@foblex/flow';
import { HxButton } from '@gravionlabs/helix-ui';
import { CanvasConnection, CanvasNode } from './canvas-model';
import { CanvasNodeTemplate } from './canvas-node-template';

/** Free space around the diagram after a fit, in px. */
const FIT_PADDING = { x: 40, y: 40 };

/**
 * The drawing area: a grid that pans (drag) and zooms (wheel, pinch, buttons), with the nodes and
 * connections it is given. It fills its parent and knows no kind of diagram.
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
export class Canvas {
  readonly nodes = input<readonly CanvasNode[]>([]);
  readonly connections = input<readonly CanvasConnection[]>([]);

  protected readonly nodeTemplate = contentChild(CanvasNodeTemplate);
  protected readonly behavior = EFConnectionBehavior.FLOATING;

  private readonly canvas = viewChild.required(FCanvasComponent);
  private readonly zoom = viewChild.required(FZoomDirective);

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
    if (this.nodes().length > 0) this.fit(false);
  }
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
