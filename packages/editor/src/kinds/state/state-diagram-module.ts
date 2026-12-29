import { computed, inject } from '@angular/core';
import {
  clearStatePositions,
  layoutStateDiagram,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { StateCanvas } from './state-canvas';
import { addedUnder } from '../nested-changes';
import {
  STATE_NESTING,
  addHistory,
  addNewState,
  alignStates,
  arrangeable,
  distributeStates,
  historyRefusal,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './state-changes';
import { StateInspector } from './state-inspector';
import { searchableStateElements } from './state-search';
import { STATE_SHORTCUTS } from './state-shortcuts';

// Material Icons (Apache 2.0): "add_box", "lens", "radio_button_checked" and "delete"; the choice,
// fork, join and history are drawn after their shapes.
const ADD_ICONS: Readonly<Record<(typeof ADDABLE)[number]['type'], string>> = {
  state:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  initial: 'M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2z',
  final:
    'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z',
  choice: 'M12 2 22 12 12 22 2 12 12 2zm0 3L5 12l7 7 7-7-7-7z',
  fork: 'M11 2h2v7h-2zM3 10h18v4H3zM6 15h2v7H6zM16 15h2v7h-2z',
  join: 'M6 2h2v7H6zM16 2h2v7h-2zM3 10h18v4H3zM11 15h2v7h-2z',
  history:
    'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zM8 7h2v4h4V7h2v10h-2v-4h-4v4H8z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'state', id: 'add-state', label: 'Add state' },
  { type: 'initial', id: 'add-start', label: 'Add start' },
  { type: 'final', id: 'add-end', label: 'Add end' },
  { type: 'choice', id: 'add-choice', label: 'Add choice' },
  { type: 'fork', id: 'add-fork', label: 'Add fork' },
  { type: 'join', id: 'add-join', label: 'Add join' },
  { type: 'history', id: 'add-history', label: 'Add history' },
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
    /** Why there is no history to add; the other elements can always be added. */
    const refusal = computed(() => historyRefusal(store.model(), selection.ids()));
    const add = ({ type, id, label }: (typeof ADDABLE)[number]): CommandContribution => ({
      id,
      label,
      icon: ADD_ICONS[type],
      group: 'edit',
      // A history goes into the selected state, so the menu of an element offers it.
      ...(type === 'history'
        ? {
            onSelection: true,
            enabled: computed(() => refusal() === undefined),
            disabledReason: refusal,
          }
        : {}),
      run: (place) => {
        let added: string | undefined;
        const [selected] = selection.ids();
        store.apply((model) => {
          const change = (on: typeof model) => addNewState(on, type);
          const result =
            type === 'history'
              ? addHistory(model, selected!)
              : place
                ? addedUnder(STATE_NESTING, model, place, change)
                : change(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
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
