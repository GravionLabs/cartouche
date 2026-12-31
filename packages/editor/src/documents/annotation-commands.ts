// Adding, moving and deleting notes and frames, and adding to a frame (ADR 0975), the same for every
// kind that has them: what the registry adds to the commands and the layout of a kind, and the delete
// key and the moves of the canvas.
import { computed, inject } from '@angular/core';
import type { AnnotationSupport, Rect } from '@gravionlabs/cartouche-format';
import {
  addFrame,
  addNote,
  type AnnotationAdded,
  changeAnnotation,
  clearNotePositions,
  hasPlacedNotes,
  moveNotes,
  type NoteMove,
  removeAnnotations,
} from '@gravionlabs/cartouche-format/annotation-edits';
import { CanvasControls } from '../canvas/canvas-controls';
import { ViewMode } from '../canvas/view-mode';
import { nextPlaces } from '../kinds/next-place';
import { ANNOTATION_SHORTCUTS } from '../shortcuts/shortcuts';
import { DocumentStore } from './document-store';
import type { AddPlace, CommandContribution, LayoutContribution } from './editor-kind';
import { Selection } from './view-state';

// Material Icons (Apache 2.0): "sticky_note_2", "crop_din" and "library_add".
export const NOTE_ICON =
  'M19 3H4.99C3.89 3 3 3.9 3 5l.01 14c0 1.1.89 2 1.99 2h10l6-6V5c0-1.1-.9-2-2-2zM7 8h10v2H7V8zm5 6H7v-2h5v2zm2 5.5V14h5.5L14 19.5z';
export const FRAME_ICON =
  'M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14z';

const ADD_TO_FRAME_ICON =
  'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z';

/** A note cannot be without a text. */
const NEW_TEXT = 'Note';

/** A text as a text area holds it. */
export const asTyped = (text: string): string => text.replace(/\r\n?/g, '\n');

/**
 * The text a note gets from a text area that started with `before`; `undefined` where it keeps the
 * one it has, as a field nobody typed in or one that was emptied does not change it.
 */
export function typedNoteText(before: string, typed: string): string | undefined {
  return typed === asTyped(before) ? undefined : typed.trim() || undefined;
}

interface Editing {
  readonly store: DocumentStore;
  readonly selection: Selection;
  readonly viewMode: ViewMode;
}

/** The commands of a kind with those for notes and frames; called in the injector of its document. */
export function withAnnotationCommands(
  own: readonly CommandContribution[],
): readonly CommandContribution[] {
  const store = inject(DocumentStore);
  const support = store.kind.annotations;
  if (!support) return own;
  const editing = { store, selection: inject(Selection), viewMode: inject(ViewMode) };
  const adding = addingCommands(support, editing);
  const at = own.findIndex(({ id }) => id === 'delete');
  if (at < 0) return [...own, ...adding];
  return [
    ...own.slice(0, at),
    ...adding,
    wideDelete(support, editing, own[at]!),
    ...own.slice(at + 1),
  ];
}

function addingCommands(
  support: AnnotationSupport<unknown>,
  { store, selection, viewMode }: Editing,
): readonly CommandContribution[] {
  const controls = inject(CanvasControls);
  const targets = computed(() => {
    const known = new Set(support.targets(store.model()));
    return selection.ids().filter((id) => known.has(id));
  });
  const changeable = computed(() => !store.locked() && !viewMode.on());

  /** Adds, selects and brings into view. */
  const add = (change: (model: unknown) => AnnotationAdded<unknown>) => {
    if (!changeable()) return;
    let id: string | undefined;
    store.apply((model) => {
      const added = change(model);
      id = added.id;
      return added.model;
    });
    if (id === undefined) return;
    selection.set([id]);
    const canvas = controls.canvas();
    const rect = canvas?.places().get(id);
    if (rect) canvas?.revealWhenDrawn(rect);
  };

  /** Without a canvas to have a middle, the layout finds the place. */
  const placeInView = (): Pick<AddPlace, 'at' | 'gap'> | undefined => {
    const canvas = controls.canvas();
    return canvas ? { at: canvas.viewMiddle() } : undefined;
  };
  const addFree = (model: unknown, place = placeInView()): AnnotationAdded<unknown> => {
    const added = addNote(support, model, { text: NEW_TEXT });
    if (added.id === undefined || !place) return added;
    const { id } = added;
    const notes = store.kind.layout(added.model).annotations?.notes;
    const size = notes?.get(id);
    if (!size) return added;
    // Beside another note, as the second one added in the middle would hide the first.
    const others: Rect[] = [...notes!].flatMap(([other, rect]) => (other === id ? [] : [rect]));
    const [at] = nextPlaces(size, place.at, others, undefined, place.gap);
    return { model: moveNotes(support, added.model, [{ id, position: at! }]), id };
  };

  const linkedOnly = !!support.linkedNotesOnly;
  const canNote = computed(() => changeable() && (!linkedOnly || targets().length === 1));
  const canFrame = computed(() => changeable() && targets().length > 0);
  const reason = (missing: string) =>
    computed(() => {
      if (viewMode.on()) return 'not in view mode';
      return store.locked() ? undefined : missing;
    });
  /** The one selected frame and the selected elements it does not have yet. */
  const growth = computed(() => {
    const ids = selection.ids();
    const [frame, ...others] = support
      .list(store.model())
      .flatMap((a) => (a.type === 'frame' && ids.includes(a.id) ? [a] : []));
    if (!frame || others.length > 0) return undefined;
    const more = targets().filter((id) => !frame.around.includes(id));
    return more.length > 0 ? { id: frame.id, around: [...frame.around, ...more] } : undefined;
  });
  return [
    {
      id: ANNOTATION_SHORTCUTS.note.id,
      label: linkedOnly ? 'Add linked note' : 'Add note',
      icon: NOTE_ICON,
      group: 'edit',
      shortcut: ANNOTATION_SHORTCUTS.note.keys[0],
      onSelection: linkedOnly ? true : 'too',
      enabled: canNote,
      disabledReason: reason('needs one selected element'),
      run: (place) => {
        const [to, ...more] = targets();
        const linked = to !== undefined && more.length === 0;
        add((model) =>
          linked ? addNote(support, model, { text: NEW_TEXT, to }) : addFree(model, place),
        );
      },
    },
    {
      id: ANNOTATION_SHORTCUTS.frame.id,
      label: 'Add frame',
      icon: FRAME_ICON,
      group: 'edit',
      shortcut: ANNOTATION_SHORTCUTS.frame.keys[0],
      onSelection: true,
      enabled: canFrame,
      disabledReason: reason('needs a selected element'),
      run: () => add((model) => addFrame(support, model, targets())),
    },
    {
      id: 'add-to-frame',
      label: 'Add to frame',
      icon: ADD_TO_FRAME_ICON,
      group: 'edit',
      onSelection: true,
      enabled: computed(() => changeable() && !!growth()),
      disabledReason: reason('needs a frame and an element outside it'),
      run: () => {
        const grown = growth();
        if (!grown || !changeable()) return;
        store.apply((model) =>
          changeAnnotation(support, model, grown.id, { around: grown.around }),
        );
      },
    },
  ];
}

/** The command `delete` of a kind, which then also takes the selected notes and frames. */
function wideDelete(
  support: AnnotationSupport<unknown>,
  editing: Editing,
  own: CommandContribution,
): CommandContribution {
  const { store, selection, viewMode } = editing;
  return {
    ...own,
    enabled: computed(() =>
      annotationsAmong(support, store.model(), selection.ids()).length > 0
        ? !store.locked() && !viewMode.on()
        : (own.enabled?.() ?? true),
    ),
    run: (place) =>
      deleteWithAnnotations(editing, selection.ids(), (elements) => {
        // The kind deletes what is selected, and knows nothing of notes and frames.
        selection.set(elements);
        own.run(place);
      }),
  };
}

/**
 * Deletes what `ids` name in one undo step: the notes and frames here, the elements with
 * `deleteElements` of the kind, which is not called when there are none among notes and frames. In
 * view mode a selection with a note or frame stays whole.
 */
export function deleteWithAnnotations(
  { store, selection, viewMode }: Editing,
  ids: readonly string[],
  deleteElements: (ids: readonly string[]) => void,
): void {
  const support = store.kind.annotations;
  const before = store.model();
  const annotations = support ? annotationsAmong(support, before, ids) : [];
  if (!support || annotations.length === 0) {
    deleteElements(ids);
    return;
  }
  if (store.locked() || viewMode.on()) return;
  const elements = ids.filter((id) => !annotations.includes(id));
  inOneStep(
    store,
    () => elements.length > 0 && deleteElements(elements),
    (model) => removeAnnotations(support, model, annotations),
  );
  selection.set(selection.ids().filter((id) => !annotations.includes(id)));
}

/** Moves notes in one undo step with the elements, which `moveElements` of the kind moves. */
export function moveWithNotes(
  store: DocumentStore,
  notes: readonly NoteMove[],
  moveElements: () => void,
): void {
  const support = store.kind.annotations;
  if (!support) moveElements();
  else inOneStep(store, moveElements, (model) => moveNotes(support, model, notes));
}

/** The layout of a kind, which then also clears the positions of the notes. */
export function withNoteLayout(
  store: DocumentStore,
  own: LayoutContribution | undefined,
): LayoutContribution | undefined {
  const support = store.kind.annotations;
  if (!own || !support) return own;
  return {
    ...own,
    arranged: computed(() => own.arranged() || hasPlacedNotes(support, store.model())),
    layOutAnew: () =>
      inOneStep(
        store,
        () => own.layOutAnew(),
        (model) => clearNotePositions(support, model),
      ),
  };
}

/** What the kind does with its elements, then the `change` of notes and frames, as one undo step. */
function inOneStep(
  store: DocumentStore,
  ofKind: () => void,
  change: (model: unknown) => unknown,
): void {
  const before = store.model();
  ofKind();
  // The kind may have changed nothing, as for the root of a tree: then there is no step to complete.
  if (store.model() === before) store.apply(change);
  else store.amend(change);
}

function annotationsAmong(
  support: AnnotationSupport<unknown>,
  model: unknown,
  ids: readonly string[],
): readonly string[] {
  return support.list(model).flatMap(({ id }) => (ids.includes(id) ? [id] : []));
}
