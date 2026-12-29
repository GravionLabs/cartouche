import { computed, inject } from '@angular/core';
import {
  type ActivityDiagram,
  activityDiagramKind,
  type ActivityNodeType,
  clearActivityPositions,
  layoutActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { ActivityCanvas } from './activity-canvas';
import {
  addNodeAt,
  addNewNode,
  alignNodes,
  arrangeable,
  distributeNodes,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './activity-changes';
import { ActivityInspector } from './activity-inspector';
import { searchableActivityElements } from './activity-search';
import { ACTIVITY_SHORTCUTS } from './activity-shortcuts';

// Material Icons (Apache 2.0): "add_box", "lens", "radio_button_checked" and "delete"; the diamond
// and the bar are drawn here.
const ADD_ICONS: Readonly<Record<ActivityNodeType, string>> = {
  action:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  initial: 'M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2z',
  final:
    'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm0-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z',
  decision: 'M12 2 2 12l10 10 10-10zm0 2.8 7.2 7.2-7.2 7.2L4.8 12z',
  fork: 'M3 10h18v4H3zM11 3h2v7h-2zM6 14h2v7H6zm10 0h2v7h-2z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'action', id: 'add-action', label: 'Add action' },
  { type: 'decision', id: 'add-decision', label: 'Add decision' },
  { type: 'fork', id: 'add-fork', label: 'Add fork' },
  { type: 'initial', id: 'add-start', label: 'Add start' },
  { type: 'final', id: 'add-end', label: 'Add end' },
] as const;

export const activityDiagramModule: DiagramEditorModule<ActivityDiagram> = {
  kind: activityDiagramKind,
  canvas: ActivityCanvas,
  inspector: ActivityInspector,
  providers: [],
  shortcuts: ACTIVITY_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
    return computed(() => searchableActivityElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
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
      layOutAnew: () => store.apply(clearActivityPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    const add = ({ type, id, label }: (typeof ADDABLE)[number]): CommandContribution => ({
      id,
      label,
      icon: ADD_ICONS[type],
      group: 'edit',
      run: (place) => {
        let added: string | undefined;
        store.apply((model) => {
          const result = place ? addNodeAt(model, type, place) : addNewNode(model, type);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutActivityDiagram(store.model()).elements.get(added);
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
