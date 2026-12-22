import { Directive, inject, input, TemplateRef } from '@angular/core';
import { CanvasNode } from './canvas-model';

export interface CanvasNodeContext<N extends CanvasNode> {
  readonly $implicit: N;
}

/** `<ng-template cxNode [cxNodeOf]="nodes" let-node>…</ng-template>`: the content of each node of a canvas. */
@Directive({ selector: 'ng-template[cxNode]' })
export class CanvasNodeTemplate<N extends CanvasNode = CanvasNode> {
  readonly template = inject<TemplateRef<CanvasNodeContext<N>>>(TemplateRef);
  /** Only gives `let-node` the type of the nodes. */
  readonly cxNodeOf = input<readonly N[]>();

  static ngTemplateContextGuard<N extends CanvasNode>(
    _directive: CanvasNodeTemplate<N>,
    _context: unknown,
  ): _context is CanvasNodeContext<N> {
    return true;
  }
}
