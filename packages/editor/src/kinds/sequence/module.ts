// The lazy chunk of the sequence diagram editor.
import { computed, inject } from '@angular/core';
import {
  layoutSequenceDiagram,
  sequenceDiagramKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { addNewParticipant, removeElements } from './edits';
import { SequenceCanvas } from './sequence-canvas';
import { SequenceInspector } from './sequence-inspector';
import { searchableSequenceElements } from './sequence-search';
import { SEQUENCE_SHORTCUTS } from './sequence-shortcuts';
import { WalkthroughStore } from './walkthrough-store';

// Material Icons (Apache 2.0): "person_add", "play_arrow" and "delete".
const ADD_PARTICIPANT_ICON =
  'M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z';
const WALKTHROUGH_ICON = 'M8 5v14l11-7z';
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

function commands(): readonly CommandContribution[] {
  const store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  const selection = inject(Selection);
  const controls = inject(CanvasControls);
  const walkthrough = inject(WalkthroughStore);
  return [
    {
      id: 'add-participant',
      label: 'Add participant',
      icon: ADD_PARTICIPANT_ICON,
      group: 'edit',
      enabled: computed(() => !store.locked()),
      run: () => {
        let added: string | undefined;
        store.apply((model) => {
          const result = addNewParticipant(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        const rect = layoutSequenceDiagram(store.model()).elements.get(added);
        if (rect) controls.canvas()?.revealWhenDrawn(rect);
      },
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: DELETE_ICON,
      group: 'edit',
      // The canvas listens for the key.
      shortcut: 'Delete',
      enabled: computed(
        () => !store.locked() && removeElements(store.model(), selection.ids()) !== store.model(),
      ),
      run: () => {
        store.apply((model) => removeElements(model, selection.ids()));
        selection.clear();
      },
    },
    {
      id: 'walkthrough',
      label: 'Walkthrough',
      icon: WALKTHROUGH_ICON,
      group: 'bar',
      enabled: computed(() => walkthrough.active() || walkthrough.available()),
      pressed: walkthrough.active,
      run: () => (walkthrough.active() ? walkthrough.end() : walkthrough.start()),
    },
  ];
}

export const sequenceModule: DiagramEditorModule<SequenceDiagram> = {
  kind: sequenceDiagramKind,
  canvas: SequenceCanvas,
  inspector: SequenceInspector,
  providers: [WalkthroughStore],
  shortcuts: SEQUENCE_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
    return computed(() => searchableSequenceElements(store.model()));
  },
  commands,
};
