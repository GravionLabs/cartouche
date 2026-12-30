import { computed, inject } from '@angular/core';
import {
  clearComponentPositions,
  type ComponentDiagram,
  componentDiagramKind,
  type ComponentElementType,
  layoutComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { ComponentCanvas } from './component-canvas';
import { addedUnder } from '../nested-changes';
import {
  COMPONENT_NESTING,
  addNewElement,
  alignElements,
  arrangeable,
  distributeElements,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './component-changes';
import { ComponentInspector } from './component-inspector';
import { searchableComponentElements } from './component-search';
import { COMPONENT_SHORTCUTS } from './component-shortcuts';

// Material Icons (Apache 2.0): "add_box", "create_new_folder", "add_circle_outline" and "delete".
const ADD_ICONS: Readonly<Record<ComponentElementType, string>> = {
  component:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  package:
    'M20 6h-8l-2-2H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3v2z',
  interface:
    'M13 7h-2v4H7v2h4v4h2v-4h4v-2h-4V7zm-1-5C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'component', id: 'add-component', label: 'Add component' },
  { type: 'package', id: 'add-package', label: 'Add package' },
  { type: 'interface', id: 'add-interface', label: 'Add interface' },
] as const;

export const componentDiagramModule: DiagramEditorModule<ComponentDiagram> = {
  kind: componentDiagramKind,
  canvas: ComponentCanvas,
  inspector: ComponentInspector,
  providers: [],
  shortcuts: COMPONENT_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
    return computed(() => searchableComponentElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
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
      layOutAnew: () => store.apply(clearComponentPositions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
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
          const result = place
            ? addedUnder(COMPONENT_NESTING, model, place, change)
            : change(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutComponentDiagram(store.model()).elements.get(added);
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
