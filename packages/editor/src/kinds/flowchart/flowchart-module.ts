import { computed, inject } from '@angular/core';
import {
  clearFlowchartPositions,
  type Flowchart,
  FLOWCHART_SHAPES,
  flowchartKind,
  type FlowchartShape,
  layoutFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { FlowchartCanvas } from './flowchart-canvas';
import {
  alignNodes,
  arrangeable,
  distributeNodes,
  groupsAmong,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './flowchart-changes';
import { FlowchartInspector } from './flowchart-inspector';
import { searchableFlowchartElements } from './flowchart-search';
import { FLOWCHART_SHORTCUTS } from './flowchart-shortcuts';
import { FlowchartSpeech } from './flowchart-speech';
import { SHAPE_TEXTS } from './flowchart-texts';

/** The shapes of the buttons, drawn as outlines in a box of 24×24. */
const ADD_ICONS: Readonly<Record<FlowchartShape, string>> = {
  process: 'M2 6h20v12H2zM4 8v8h16V8z',
  decision: 'M12 2l10 10-10 10L2 12zM5 12l7 7 7-7-7-7z',
  terminator: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6zm0 2a4 4 0 0 0 0 8h8a4 4 0 0 0 0-8z',
  'input-output': 'M7 6h15l-5 12H2zm1.3 2L5 16h10.7L19 8z',
  database:
    'M12 2c5 0 8 1.5 8 3.500v13c0 2-3 3.500-8 3.500s-8-1.500-8-3.500v-13C4 3.500 7 2 12 2zM6 8v10.500c.5.600 2.500 1.500 6 1.500s5.500-.9 6-1.500V8c-1.500.7-3.500 1-6 1s-4.500-.3-6-1z',
  subprocess: 'M2 6h20v12H2zM4 8v8h2V8zm4 0v8h8V8zm10 0v8h2V8z',
  circle: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
};
// Material Icons (Apache 2.0): "delete".
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

// Material Icons (Apache 2.0): "library_add" and "layers_clear".
const GROUP_ICON =
  'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z';
const UNGROUP_ICON =
  'M19.81 14.99l1.19-.92-1.43-1.43-1.19.92 1.43 1.43zm-.45-4.72L21 9l-9-7-2.91 2.27 7.87 7.88 2.4-1.88zM3.27 1L2 2.27l4.22 4.22L3 9l1.63 1.27L12 16l2.1-1.63 1.43 1.43L12 18.54l-7.37-5.73L3 14.07l9 7 4.95-3.85L20.73 21 22 19.73 3.27 1z';

export const flowchartModule: DiagramEditorModule<Flowchart> = {
  kind: flowchartKind,
  canvas: FlowchartCanvas,
  inspector: FlowchartInspector,
  providers: [FlowchartSpeech],
  shortcuts: FLOWCHART_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<Flowchart>>(DocumentStore);
    return computed(() => searchableFlowchartElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<Flowchart>>(DocumentStore);
    const selection = inject(Selection);
    /** How many selected nodes can be arranged; none while the document is locked. */
    const selected = computed(() =>
      store.locked() ? 0 : arrangeable(store.model(), selection.ids()).length,
    );
    return {
      arrange: {
        canAlign: computed(() => selected() >= 2),
        canDistribute: computed(() => selected() >= 3),
        align: (alignment) => store.apply((model) => alignNodes(model, selection.ids(), alignment)),
        distribute: (axis) => store.apply((model) => distributeNodes(model, selection.ids(), axis)),
      },
      direction: computed(() => store.model().direction ?? 'top-bottom'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearFlowchartPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<Flowchart>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    const speech = inject(FlowchartSpeech);
    const add = (shape: FlowchartShape): CommandContribution => ({
      id: `add-${shape}`,
      label: `Add ${SHAPE_TEXTS[shape].toLowerCase()}`,
      icon: ADD_ICONS[shape],
      group: 'edit',
      run: (place) => {
        const added = speech.add(shape, place);
        if (added === undefined) return;
        place?.added(added);
        const rect = layoutFlowchart(store.model()).elements.get(added);
        if (rect) controls.canvas()?.revealWhenDrawn(rect);
      },
    });
    const canGroup = computed(() => {
      const ids = new Set(selection.ids());
      return !store.locked() && store.model().nodes.some(({ id }) => ids.has(id));
    });
    const canUngroup = computed(
      () => !store.locked() && groupsAmong(store.model(), selection.ids()).length > 0,
    );
    return [
      ...FLOWCHART_SHAPES.map(add),
      {
        id: 'group',
        label: 'Group',
        icon: GROUP_ICON,
        group: 'edit',
        onSelection: true,
        enabled: canGroup,
        run: () => speech.group(selection.ids()),
      },
      {
        id: 'ungroup',
        label: 'Ungroup',
        icon: UNGROUP_ICON,
        group: 'edit',
        onSelection: true,
        enabled: canUngroup,
        run: () => speech.ungroup(selection.ids()),
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: DELETE_ICON,
        group: 'edit',
        enabled: computed(() => removeElements(store.model(), selection.ids()) !== store.model()),
        run: () => speech.remove(selection.ids()),
      },
    ];
  },
};
