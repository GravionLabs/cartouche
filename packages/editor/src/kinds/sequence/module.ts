// The lazy chunk of the sequence diagram editor.
import { computed, inject } from '@angular/core';
import { sequenceDiagramKind, type SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { removeElements } from './edits';
import { SequenceCanvas } from './sequence-canvas';
import { SequenceInspector } from './sequence-inspector';

// Material Icons "delete" (Apache 2.0).
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

function commands(): readonly CommandContribution[] {
  const store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  const selection = inject(Selection);
  return [
    {
      id: 'delete',
      label: 'Delete',
      icon: DELETE_ICON,
      group: 'edit',
      // The canvas listens for the key.
      shortcut: 'Delete',
      enabled: computed(() => removeElements(store.model(), selection.ids()) !== store.model()),
      run: () => {
        store.apply((model) => removeElements(model, selection.ids()));
        selection.clear();
      },
    },
  ];
}

export const sequenceModule: DiagramEditorModule<SequenceDiagram> = {
  kind: sequenceDiagramKind,
  canvas: SequenceCanvas,
  inspector: SequenceInspector,
  providers: [],
  details: diagramDetails,
  commands,
};
