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
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './flowchart-changes';
import { FlowchartInspector } from './flowchart-inspector';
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

export const flowchartModule: DiagramEditorModule<Flowchart> = {
  kind: flowchartKind,
  canvas: FlowchartCanvas,
  inspector: FlowchartInspector,
  providers: [FlowchartSpeech],
  shortcuts: FLOWCHART_SHORTCUTS,
  details: diagramDetails,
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
      run: () => {
        const added = speech.add(shape);
        if (added === undefined) return;
        const rect = layoutFlowchart(store.model()).elements.get(added);
        if (rect) controls.canvas()?.revealWhenDrawn(rect);
      },
    });
    return [
      ...FLOWCHART_SHAPES.map(add),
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
