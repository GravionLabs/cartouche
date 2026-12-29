import { computed, inject } from '@angular/core';
import {
  type DeploymentDiagram,
  deploymentDiagramKind,
  layoutDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { DeploymentCanvas } from './deployment-canvas';
import { addedUnder } from '../nested-changes';
import {
  DEPLOYMENT_NESTING,
  addNewElement,
  alignElements,
  arrangeable,
  clearPositions,
  distributeElements,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './deployment-changes';
import { DeploymentInspector } from './deployment-inspector';
import { searchableDeploymentElements } from './deployment-search';
import { DEPLOYMENT_SHORTCUTS } from './deployment-shortcuts';

// Material Icons (Apache 2.0): "add_box", "note_add" and "delete".
const ADDABLE = [
  {
    type: 'node',
    id: 'add-node',
    label: 'Add node',
    icon: 'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  },
  {
    type: 'artifact',
    id: 'add-artifact',
    label: 'Add artifact',
    icon: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 14h-3v3h-2v-3H8v-2h3v-3h2v3h3v2zm-3-7V3.5L18.5 9H13z',
  },
] as const;
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const deploymentDiagramModule: DiagramEditorModule<DeploymentDiagram> = {
  kind: deploymentDiagramKind,
  canvas: DeploymentCanvas,
  inspector: DeploymentInspector,
  providers: [],
  shortcuts: DEPLOYMENT_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
    return computed(() => searchableDeploymentElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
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
      layOutAnew: () => store.apply(clearPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    const add = ({ type, id, label, icon }: (typeof ADDABLE)[number]): CommandContribution => ({
      id,
      label,
      icon,
      group: 'edit',
      run: (place) => {
        let added: string | undefined;
        store.apply((model) => {
          const change = (on: typeof model) => addNewElement(on, type);
          const result = place
            ? addedUnder(DEPLOYMENT_NESTING, model, place, change)
            : change(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutDeploymentDiagram(store.model()).elements.get(added);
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
