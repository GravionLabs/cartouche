import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { InspectorFrame } from '../../inspector/inspector-frame';

// Material Icons "swap_horiz" (Apache 2.0).
const ICON = 'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z';

/** So far only the name and description of the diagram; its fields are not edited here yet. */
@Component({
  selector: 'cx-sequence-inspector',
  imports: [InspectorFrame],
  template: `
    <cx-inspector-frame
      [icon]="icon"
      kind="Sequence diagram"
      [name]="store.model().name"
      [collapsible]="!!store.model().description"
    >
      @if (store.model().description; as description) {
        <p>{{ description }}</p>
      }
    </cx-inspector-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SequenceInspector {
  protected readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  protected readonly icon = ICON;
}
