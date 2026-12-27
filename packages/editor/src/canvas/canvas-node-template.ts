import { Directive, inject, input, TemplateRef } from '@angular/core';
import { CanvasGroup, CanvasNode } from './canvas-model';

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

export interface CanvasGroupContext<G extends CanvasGroup> {
  readonly $implicit: G;
}

/** `<ng-template cxGroup [cxGroupOf]="groups" let-group>…</ng-template>`: the content of each group of a canvas. */
@Directive({ selector: 'ng-template[cxGroup]' })
export class CanvasGroupTemplate<G extends CanvasGroup = CanvasGroup> {
  readonly template = inject<TemplateRef<CanvasGroupContext<G>>>(TemplateRef);
  /** Only gives `let-group` the type of the groups. */
  readonly cxGroupOf = input<readonly G[]>();

  static ngTemplateContextGuard<G extends CanvasGroup>(
    _directive: CanvasGroupTemplate<G>,
    _context: unknown,
  ): _context is CanvasGroupContext<G> {
    return true;
  }
}

/**
 * `<ng-template cxLineField>…</ng-template>`: the field that stands in the place of the text of a line
 * named by `editedText` of a canvas.
 */
@Directive({ selector: 'ng-template[cxLineField]' })
export class CanvasLineFieldTemplate {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}
