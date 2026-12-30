import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, type Injector, input } from '@angular/core';
import type { OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { AnnotationInspector } from './annotation-inspector';

/**
 * The inspector of a document: that of its kind, or, while nothing but notes and frames is selected,
 * the {@link AnnotationInspector}.
 */
@Component({
  selector: 'cx-document-inspector',
  imports: [NgComponentOutlet],
  template: `
    @if (annotations()) {
      <ng-container
        *ngComponentOutlet="
          annotationInspector;
          inputs: { searchable: document().searchable };
          injector: injector() ?? document().injector;
          environmentInjector: document().injector
        "
      />
    } @else {
      <ng-container
        *ngComponentOutlet="
          document().module.inspector;
          injector: injector() ?? document().injector;
          environmentInjector: document().injector
        "
      />
    }
  `,
  // Lets the frame inside shrink, so that its content scrolls.
  styles: `
    :host ::ng-deep > * {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentInspector {
  readonly document = input.required<OpenDocument>();
  /** In place of that of the document, to tell the inspector more. */
  readonly injector = input<Injector>();

  protected readonly annotationInspector = AnnotationInspector;

  protected readonly annotations = computed(() => {
    const { store, injector } = this.document();
    const support = store.kind.annotations;
    const ids = injector.get(Selection).ids();
    if (!support || ids.length === 0) return false;
    const known = new Set(support.list(store.model()).map(({ id }) => id));
    return ids.every((id) => known.has(id));
  });
}
