import { computed, inject } from '@angular/core';
import { clearPositions, type ClassDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import type { DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { ClassCanvas } from './class-canvas';
import { ClassInspector } from './class-inspector';
import { isArranged, removeElements, setDirection, setSpacing } from './class-changes';

// Material Icons "delete" (Apache 2.0).
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const classDiagramModule: DiagramEditorModule = {
  canvas: ClassCanvas,
  inspector: ClassInspector,
  providers: [],
  layout: () => {
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
    return {
      direction: computed(() => store.model().direction ?? 'top-bottom'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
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
  },
};
