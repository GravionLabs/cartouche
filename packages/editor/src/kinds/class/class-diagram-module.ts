import { computed, inject } from '@angular/core';
import {
  alignClasses,
  type ClassDiagram,
  classDiagramKind,
  clearPositions,
  distributeClasses,
  layoutClassDiagram,
} from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { AddPlace, DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { diagramDetails } from '../diagram-details';
import { searchableClassElements } from './class-search';
import { ClassCanvas } from './class-canvas';
import { classCodeImporter } from './class-code-importer';
import { ClassInspector } from './class-inspector';
import { CLASS_SHORTCUTS } from './class-shortcuts';
import { addedUnder } from '../nested-changes';
import {
  PACKAGE_NESTING,
  addNewClass,
  addNewPackage,
  isArranged,
  removeElements,
  setDirection,
  setSpacing,
} from './class-changes';

// Material Icons (Apache 2.0): "add_box", "create_new_folder" and "delete".
const ADD_CLASS_ICON =
  'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z';
const ADD_PACKAGE_ICON =
  'M20 6h-8l-2-2H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3v2z';
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const classDiagramModule: DiagramEditorModule<ClassDiagram> = {
  kind: {
    ...classDiagramKind,
    importers: [...(classDiagramKind.importers ?? []), classCodeImporter()],
  },
  canvas: ClassCanvas,
  inspector: ClassInspector,
  providers: [],
  shortcuts: CLASS_SHORTCUTS,
  details: diagramDetails,
  searchable: () => {
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
    return computed(() => searchableClassElements(store.model()));
  },
  layout: () => {
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
    const selection = inject(Selection);
    /** How many classes are selected; none while the document is locked. */
    const selected = computed(() => {
      if (store.locked()) return 0;
      const ids = new Set(selection.ids());
      return store.model().classes.filter((c) => ids.has(c.id)).length;
    });
    return {
      arrange: {
        canAlign: computed(() => selected() >= 2),
        canDistribute: computed(() => selected() >= 3),
        align: (alignment) =>
          store.apply((model) => alignClasses(model, selection.ids(), alignment)),
        distribute: (axis) =>
          store.apply((model) => distributeClasses(model, selection.ids(), axis)),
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
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    /** Adds, selects and brings into view. */
    const add = (change: typeof addNewClass, place?: AddPlace) => {
      let added: string | undefined;
      store.apply((model) => {
        const result = place ? addedUnder(PACKAGE_NESTING, model, place, change) : change(model);
        added = result.id;
        return result.diagram;
      });
      if (added === undefined) return;
      selection.set([added]);
      place?.added(added);
      const rect = layoutClassDiagram(store.model()).elements.get(added);
      if (rect) controls.canvas()?.revealWhenDrawn(rect);
    };
    return [
      {
        id: 'add-class',
        label: 'Add class',
        icon: ADD_CLASS_ICON,
        group: 'edit',
        run: (place) => add(addNewClass, place),
      },
      {
        id: 'add-package',
        label: 'Add package',
        icon: ADD_PACKAGE_ICON,
        group: 'edit',
        run: (place) => add(addNewPackage, place),
      },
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
