import { computed, inject } from '@angular/core';
import {
  type C4Diagram,
  c4DiagramKind,
  type C4ElementType,
  clearC4Positions,
  layoutC4Diagram,
} from '@gravionlabs/cartouche-c4';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { CommandContribution, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { C4Canvas } from './c4-canvas';
import { addedUnder } from '../nested-changes';
import {
  C4_NESTING,
  addNewElement,
  alignElements,
  arrangeable,
  distributeElements,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './c4-changes';
import { C4Inspector } from './c4-inspector';
import { searchableC4Elements } from './c4-search';
import { C4_SHORTCUTS } from './c4-shortcuts';

// Material Icons (Apache 2.0): "person_add", "add_box", "dns", "select_all" and "delete".
const ADD_ICONS: Readonly<Record<C4ElementType, string>> = {
  person:
    'M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  system:
    'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z',
  container:
    'M20 13H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1zM7 19c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM20 3H4c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h16c.55 0 1-.45 1-1V4c0-.55-.45-1-1-1zM7 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
  boundary:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2z',
};
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

const ADDABLE = [
  { type: 'person', id: 'add-person', label: 'Add person' },
  { type: 'system', id: 'add-system', label: 'Add system' },
  { type: 'container', id: 'add-container', label: 'Add container' },
  { type: 'boundary', id: 'add-boundary', label: 'Add boundary' },
] as const;

export const c4DiagramModule: DiagramEditorModule<C4Diagram> = {
  kind: c4DiagramKind,
  canvas: C4Canvas,
  inspector: C4Inspector,
  providers: [],
  shortcuts: C4_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<C4Diagram>>(DocumentStore);
    return computed(() => searchableC4Elements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<C4Diagram>>(DocumentStore);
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
      layOutAnew: () => store.apply(clearC4Positions),
    };
  },
  commands: () => {
    const store = inject<DocumentStore<C4Diagram>>(DocumentStore);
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
          const result = place ? addedUnder(C4_NESTING, model, place, change) : change(model);
          added = result.id;
          return result.diagram;
        });
        if (added === undefined) return;
        selection.set([added]);
        place?.added(added);
        const rect = layoutC4Diagram(store.model()).elements.get(added);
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
