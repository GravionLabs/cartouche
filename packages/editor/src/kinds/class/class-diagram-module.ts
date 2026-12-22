import { computed, inject } from '@angular/core';
import { type ClassDiagram, clearPositions, layoutClassDiagram } from '@gravionlabs/cartouche-uml';
import { CanvasControls } from '../../canvas/canvas-controls';
import { DocumentStore } from '../../documents/document-store';
import type { DiagramEditorModule } from '../../documents/editor-kind';
import { Selection } from '../../documents/view-state';
import { ClassCanvas } from './class-canvas';
import { ClassInspector } from './class-inspector';
import { addNewClass, addNewPackage, removeElements } from './class-changes';

// Material Icons (Apache 2.0): "add_box", "create_new_folder" and "auto_fix_high".
const ADD_CLASS_ICON =
  'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z';
const ADD_PACKAGE_ICON =
  'M20 6h-8l-2-2H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3v2z';
const LAYOUT_ICON =
  'm7.5 5.6 2.5 1.4-1.4-2.5L10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5zm-7.63 5.29a.996.996 0 0 0-1.41 0L1.29 18.96a.996.996 0 0 0 0 1.41l2.34 2.34c.39.39 1.02.39 1.41 0L16.7 11.05a.996.996 0 0 0 0-1.41l-2.33-2.35zm-1.03 5.49-2.12-2.12 2.44-2.44 2.12 2.12-2.44 2.44z';
// "delete".
const DELETE_ICON = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

export const classDiagramModule: DiagramEditorModule = {
  canvas: ClassCanvas,
  inspector: ClassInspector,
  providers: [],
  commands: () => {
    const store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
    const selection = inject(Selection);
    const controls = inject(CanvasControls);
    /** Adds, selects and brings into view. */
    const add = (change: typeof addNewClass) => {
      let added: string | undefined;
      store.apply((model) => {
        const result = change(model);
        added = result.id;
        return result.diagram;
      });
      if (added === undefined) return;
      selection.set([added]);
      const rect = layoutClassDiagram(store.model()).elements.get(added);
      if (rect) controls.canvas()?.revealWhenDrawn(rect);
    };
    return [
      {
        id: 'add-class',
        label: 'Add class',
        icon: ADD_CLASS_ICON,
        group: 'edit',
        run: () => add(addNewClass),
      },
      {
        id: 'add-package',
        label: 'Add package',
        icon: ADD_PACKAGE_ICON,
        group: 'edit',
        run: () => add(addNewPackage),
      },
      {
        id: 'layout',
        label: 'Lay out anew',
        icon: LAYOUT_ICON,
        group: 'layout',
        enabled: computed(() => clearPositions(store.model()) !== store.model()),
        run: () => {
          store.apply(clearPositions);
          controls.canvas()?.fitWhenDrawn();
        },
      },
      {
        id: 'delete',
        label: 'Delete',
        icon: DELETE_ICON,
        group: 'edit',
        // The canvas listens for the key.
        shortcut: 'Delete',
        enabled: computed(() => removeElements(store.model(), selection.ids()) !== store.model()),
        run: () => {
          store.apply((model) => removeElements(model, selection.ids()));
          selection.clear();
        },
      },
    ];
  },
};
