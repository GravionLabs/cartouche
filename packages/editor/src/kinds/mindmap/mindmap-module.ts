import { computed, inject } from '@angular/core';
import { type MindMap, mindMapKind } from '@gravionlabs/cartouche-mindmap';
import { DocumentStore } from '../../documents/document-store';
import type { DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { MindMapCanvas } from './mindmap-canvas';
import { removeTopics } from './mindmap-changes';
import { MindMapInspector } from './mindmap-inspector';

// Material Icons (Apache 2.0): "delete".
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const mindMapModule: DiagramEditorModule<MindMap> = {
  kind: mindMapKind,
  canvas: MindMapCanvas,
  inspector: MindMapInspector,
  providers: [],
  details: diagramDetails,
  // No `layout`: a mind map arranges itself, so there is nothing for the layout menu.
  commands: () => {
    const store = inject<DocumentStore<MindMap>>(DocumentStore);
    const selection = inject(Selection);
    return [
      {
        id: 'delete',
        label: 'Delete',
        icon: DELETE_ICON,
        group: 'edit',
        // Not for the root, which stays.
        enabled: computed(() => removeTopics(store.model(), selection.ids()) !== store.model()),
        run: () => {
          store.apply((model) => removeTopics(model, selection.ids()));
          selection.clear();
        },
      },
    ];
  },
};
