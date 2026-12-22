import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';

/** The name of the diagram, until there is an inspector. */
@Component({
  selector: 'cx-class-inspector',
  template: '<h2>{{ store.model().name }}</h2>',
  styles: 'h2 { margin: var(--h-space-4); font-size: var(--h-font-size-md); }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassInspector {
  protected readonly store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
}
