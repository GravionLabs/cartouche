import { computed, inject } from '@angular/core';
import {
  alignEntities,
  clearPositions,
  distributeEntities,
  type ErDiagram,
  erDiagramKind,
  layoutErDiagram,
} from '@gravionlabs/cartouche-er';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { ErCanvas } from './er-canvas';
import {
  addNewEntityAt,
  addNewEntity,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './er-changes';
import { ErInspector } from './er-inspector';
import { searchableErElements } from './er-search';
import { ER_SHORTCUTS } from './er-shortcuts';

// Material Icons (Apache 2.0): "add_box" and "delete".
const ADD_ENTITY_ICON =
  'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z';
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const erDiagramModule: DiagramEditorModule<ErDiagram> = {
  kind: erDiagramKind,
  canvas: ErCanvas,
  inspector: ErInspector,
  providers: [],
  shortcuts: ER_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<ErDiagram>>(DocumentStore);
    return computed(() => searchableErElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<ErDiagram>>(DocumentStore);
    const selection = inject(Selection);
    /** How many entities are selected; none while the document is locked. */
    const selected = computed(() => {
      if (store.locked()) return 0;
      const ids = new Set(selection.ids());
      return store.model().entities.filter((e) => ids.has(e.id)).length;
    });
    return {
      arrange: {
        canAlign: computed(() => selected() >= 2),
        canDistribute: computed(() => selected() >= 3),
        align: (alignment) =>
          store.apply((model) => alignEntities(model, selection.ids(), alignment)),
        distribute: (axis) =>
          store.apply((model) => distributeEntities(model, selection.ids(), axis)),
      },
      direction: computed(() => store.model().direction ?? 'top-bottom'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<ErDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    return [
      {
        id: 'add-entity',
        label: 'Add entity',
        icon: ADD_ENTITY_ICON,
        group: 'edit',
        run: (place) => {
          let added: string | undefined;
          store.apply((model) => {
            const result = place ? addNewEntityAt(model, place) : addNewEntity(model);
            added = result.id;
            return result.diagram;
          });
          if (added === undefined) return;
          selection.set([added]);
          place?.added(added);
          const rect = layoutErDiagram(store.model()).elements.get(added);
          if (rect) controls.canvas()?.revealWhenDrawn(rect);
        },
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: DELETE_ICON,
        group: 'edit',
        enabled: computed(() => removeElements(store.model(), selection.ids()) !== store.model()),
        run: () => {
          store.apply((model) => removeElements(model, selection.ids()));
          selection.clear();
        },
      },
    ];
  },
};
