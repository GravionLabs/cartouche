import { computed, inject } from '@angular/core';
import {
  clearDataFlowPositions,
  type DataFlowDiagram,
  dataFlowDiagramKind,
  type DataFlowElementType,
  layoutDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { DfdCanvas } from './dfd-canvas';
import {
  addElementAt,
  addNewElement,
  alignElements,
  arrangeable,
  distributeElements,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './dfd-changes';
import { DfdInspector } from './dfd-inspector';
import { searchableDataFlowElements } from './dfd-search';
import { DFD_SHORTCUTS } from './dfd-shortcuts';
import { TYPE_TEXTS } from './dfd-texts';

/** The shapes of the elements, drawn as outlines in a box of 24×24. */
const ADD_ICONS: Readonly<Record<DataFlowElementType, string>> = {
  external: 'M2 6h20v12H2zM4 8v8h16V8z',
  process: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6zm0 2a4 4 0 0 0 0 8h8a4 4 0 0 0 0-8z',
  store: 'M2 6h20v2H2zM2 16h20v2H2z',
  // Material Icons (Apache 2.0): "select_all" without its middle.
  boundary:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2z',
};
// Material Icons (Apache 2.0): "delete".
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = ['external', 'process', 'store', 'boundary'] as const;

export const dfdDiagramModule: DiagramEditorModule<DataFlowDiagram> = {
  kind: dataFlowDiagramKind,
  canvas: DfdCanvas,
  inspector: DfdInspector,
  providers: [],
  shortcuts: DFD_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
    return computed(() => searchableDataFlowElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
    const selection = inject(Selection);
    /** How many selected elements can be arranged; none while the document is locked. */
    const selected = computed(() =>
      store.locked() ? 0 : arrangeable(store.model(), selection.ids()).length,
    );
    return {
      arrange: {
        canAlign: computed(() => selected() >= 2),
        canDistribute: computed(() => selected() >= 3),
        align: (alignment) =>
          store.apply((model) => alignElements(model, selection.ids(), alignment)),
        distribute: (axis) =>
          store.apply((model) => distributeElements(model, selection.ids(), axis)),
      },
      direction: computed(() => store.model().direction ?? 'top-bottom'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearDataFlowPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    const add = (type: DataFlowElementType): CommandContribution => ({
      id: `add-${type}`,
      label: `Add ${TYPE_TEXTS[type].toLowerCase()}`,
      icon: ADD_ICONS[type],
      group: 'edit',
      run: (place) => {
        let added: string | undefined;
        store.apply((model) => {
          const result = place ? addElementAt(model, type, place) : addNewElement(model, type);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutDataFlowDiagram(store.model()).elements.get(added);
        if (rect) controls.canvas()?.revealWhenDrawn(rect);
      },
    });
    return [
      ...ADDABLE.map(add),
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
