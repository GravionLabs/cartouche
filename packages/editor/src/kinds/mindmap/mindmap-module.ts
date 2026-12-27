import { computed, inject } from '@angular/core';
import { type MindMap, mindMapKind } from '@gravionlabs/cartouche-mindmap';
import { DocumentStore } from '../../documents/document-store';
import type { DiagramEditorModule } from '../../documents/editor-kind';
import { FoldedBranches, Selection, SHOWN_ELEMENTS } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { MindMapCanvas } from './mindmap-canvas';
import { removeTopics } from './mindmap-changes';
import { MindMapInspector } from './mindmap-inspector';
import { searchableMindMapElements } from './mindmap-search';
import { MindMapView } from './mindmap-view';
import { MindMapSpeech } from './mindmap-speech';
import { MINDMAP_SHORTCUTS } from './mindmap-shortcuts';

// Material Icons (Apache 2.0): "delete".
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const mindMapModule: DiagramEditorModule<MindMap> = {
  kind: mindMapKind,
  canvas: MindMapCanvas,
  inspector: MindMapInspector,
  providers: [
    MindMapSpeech,
    FoldedBranches,
    MindMapView,
    {
      provide: SHOWN_ELEMENTS,
      useFactory: () => {
        const view = inject(MindMapView);
        return () => view.layout().elements;
      },
    },
  ],
  shortcuts: MINDMAP_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<MindMap>>(DocumentStore);
    return computed(() => searchableMindMapElements(store.model()));
  },
  // No `layout`: a mind map arranges itself, so there is nothing for the layout menu.
  commands: () => {
    const store = inject<DocumentStore<MindMap>>(DocumentStore);
    const selection = inject(Selection);
    const speech = inject(MindMapSpeech);
    return [
      {
        id: 'delete',
        label: 'Delete',
        icon: DELETE_ICON,
        group: 'edit',
        // Not for the root, which stays.
        enabled: computed(() => removeTopics(store.model(), selection.ids()) !== store.model()),
        run: () => speech.remove(selection.ids()),
      },
    ];
  },
};
