import { computed, inject } from '@angular/core';
import {
  clearUseCasePositions,
  layoutUseCaseDiagram,
  type UseCaseDiagram,
  useCaseDiagramKind,
  type UseCaseElementType,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { UseCaseCanvas } from './use-case-canvas';
import { addedUnder } from '../nested-changes';
import {
  USE_CASE_NESTING,
  addNewElement,
  alignElements,
  arrangeable,
  distributeElements,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './use-case-changes';
import { UseCaseInspector } from './use-case-inspector';
import { searchableUseCaseElements } from './use-case-search';
import { USE_CASE_SHORTCUTS } from './use-case-shortcuts';

// Material Icons (Apache 2.0): "person_add", "add_circle_outline", "add_box" and "delete".
const ADD_ICONS: Readonly<Record<UseCaseElementType, string>> = {
  actor:
    'M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  'use-case':
    'M13 7h-2v4H7v2h4v4h2v-4h4v-2h-4V7zm-1-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
  system:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'actor', id: 'add-actor', label: 'Add actor' },
  { type: 'use-case', id: 'add-use-case', label: 'Add use case' },
  { type: 'system', id: 'add-system', label: 'Add system' },
] as const;

export const useCaseDiagramModule: DiagramEditorModule<UseCaseDiagram> = {
  kind: useCaseDiagramKind,
  canvas: UseCaseCanvas,
  inspector: UseCaseInspector,
  providers: [],
  shortcuts: USE_CASE_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
    return computed(() => searchableUseCaseElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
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
      direction: computed(() => store.model().direction ?? 'left-right'),
      spacing: computed(() => store.model().spacing ?? 'normal'),
      arranged: computed(() => isArranged(store.model())),
      setDirection: (direction) => store.apply((model) => setDirection(model, direction)),
      setSpacing: (spacing) => store.apply((model) => setSpacing(model, spacing)),
      layOutAnew: () => store.apply(clearUseCasePositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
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
          const change = (on: typeof model) => addNewElement(on, type);
          const result = place ? addedUnder(USE_CASE_NESTING, model, place, change) : change(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutUseCaseDiagram(store.model()).elements.get(added);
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
