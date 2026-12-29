import { computed, inject } from '@angular/core';
import {
  clearStatePositions,
  layoutStateDiagram,
  type StateDiagram,
  stateDiagramKind,
  type StateType,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { StateCanvas } from './state-canvas';
import {
  addNewState,
  alignStates,
  arrangeable,
  distributeStates,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './state-changes';
import { StateInspector } from './state-inspector';
import { searchableStateElements } from './state-search';
import { STATE_SHORTCUTS } from './state-shortcuts';

// Material Icons (Apache 2.0): "add_box", "lens", "radio_button_checked" and "delete".
const ADD_ICONS: Readonly<Record<Exclude<StateType, 'choice'>, string>> = {
  state:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  initial: 'M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2z',
  final:
    'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'state', id: 'add-state', label: 'Add state' },
  { type: 'initial', id: 'add-start', label: 'Add start' },
  { type: 'final', id: 'add-end', label: 'Add end' },
] as const;

export const stateDiagramModule: DiagramEditorModule<StateDiagram> = {
  kind: stateDiagramKind,
  canvas: StateCanvas,
  inspector: StateInspector,
  providers: [],
  shortcuts: STATE_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<StateDiagram>>(DocumentStore);
    return computed(() => searchableStateElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<StateDiagram>>(DocumentStore);
    const selection = inject(Selection);
    /** How many selected states can be arranged; none while the document is locked. */
    const selected = computed(() =>
      store.locked() ? 0 : arrangeable(store.model(), selection.ids()).length,
    );
    return {
      arrange: {
        canAlign: computed(() => selected() >= 2),
        canDistribute: computed(() => selected() >= 3),
        align: (alignment) =>
          store.apply((model) => alignStates(model, selection.ids(), alignment)),
        distribute: (axis) =>
          store.apply((model) => distributeStates(model, selection.ids(), axis)),
      },
      direction: computed(() => store.model().direction ?? 'top-bottom'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearStatePositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<StateDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    const add = ({ type, id, label }: (typeof ADDABLE)[number]): CommandContribution => ({
      id,
      label,
      icon: ADD_ICONS[type],
      group: 'edit',
      run: () => {
        let added: string | undefined;
        store.apply((model) => {
          const result = addNewState(model, type);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        const rect = layoutStateDiagram(store.model()).elements.get(added);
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
