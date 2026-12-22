import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';

/** So far only the name of the diagram; its fields are not edited here yet. */
@Component({
  selector: 'cx-sequence-inspector',
  template: `
    <h2>{{ store.model().name }}</h2>
    @if (store.model().description; as description) {
      <p>{{ description }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: var(--h-space-4);
    }
    h2 {
      margin: 0 0 var(--h-space-2);
      font-size: var(--h-font-size-sm);
    }
    p {
      margin: 0;
      font-size: var(--h-font-size-sm);
      color: var(--h-text-muted-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SequenceInspector {
  protected readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
}
