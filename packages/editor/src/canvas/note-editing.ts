// Editing the text of a note where it is drawn, for every kind of diagram: the canvas draws the notes,
// so it has their field too.
import { computed, effect, signal } from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';
// A single file: the package as a whole brings YAML and the layout into the first bundle.
import { changeAnnotation } from '@gravionlabs/cartouche-format/annotation-edits';
import { asTyped, typedNoteText } from '../documents/annotation-commands';
import type { DocumentStore } from '../documents/document-store';
import type { CanvasAnnotations } from './canvas-annotations';
import type { ViewMode } from './view-mode';

/** What it needs of the canvas. */
export interface NoteEditingCanvas {
  readonly store: DocumentStore | null;
  readonly viewMode: ViewMode;
  readonly element: HTMLElement;
  annotations(): CanvasAnnotations;
  reveal(rect: Rect): void;
}

interface Edited {
  readonly id: string;
  /** What the field started with, which a change from elsewhere does not replace. */
  readonly text: string;
}

export class NoteEditing {
  private readonly open = signal<Edited | undefined>(undefined);

  /** The field that is shown: none for a note that is gone or may not be changed any more. */
  private readonly shown = computed(() => {
    const open = this.open();
    if (!open || this.fixed()) return undefined;
    return this.canvas.annotations().notes.some(({ id }) => id === open.id) ? open : undefined;
  });

  constructor(private readonly canvas: NoteEditingCanvas) {
    // So that what brings the note back, such as undo, does not bring back its field.
    effect(() => {
      if (this.open() && !this.shown()) this.open.set(undefined);
    });
  }

  /** The field of the note with this id, if it has it. */
  edited(id: string): Edited | undefined {
    const shown = this.shown();
    return shown?.id === id ? shown : undefined;
  }

  start(id: string): void {
    const note = this.canvas.annotations().notes.find((found) => found.id === id);
    const text = this.textOf(id);
    if (!note || text === undefined || this.fixed() || this.edited(id)) return;
    this.canvas.reveal({ ...note.position, ...note.size });
    this.open.set({ id, text: asTyped(text) });
  }

  /** Closes the field and takes its text, as one step of undo. */
  keep(id: string, typed: string, byKey = false): void {
    // Also asked for by the field that is taken away after it was closed.
    const edited = this.edited(id);
    if (!edited) return;
    this.apply(edited, typed);
    this.close(byKey);
  }

  /** As {@link keep}, but the field stays, for what saves while it is typed in. */
  preview(id: string, typed: string): void {
    const edited = this.edited(id);
    if (edited) this.apply(edited, typed);
  }

  giveUp(): void {
    this.close(true);
  }

  private apply({ id, text: before }: Edited, typed: string): void {
    const { store } = this.canvas;
    const support = store?.kind.annotations;
    const text = typedNoteText(before, typed);
    if (!store || !support || text === undefined) return;
    store.apply((model) => changeAnnotation(support, model, id, { text }));
  }

  private close(byKey: boolean): void {
    this.open.set(undefined);
    const { element } = this.canvas;
    const focus = () =>
      element.querySelector<HTMLElement>('f-flow')?.focus({ preventScroll: true });
    if (byKey) focus();
    // A field that was left has given the focus away, unless to nothing: that is known only later.
    else
      setTimeout(() => {
        const { activeElement, body } = element.ownerDocument;
        if (element.isConnected && (!activeElement || activeElement === body)) focus();
      });
  }

  private fixed(): boolean {
    return this.canvas.viewMode.on() || !!this.canvas.store?.locked();
  }

  private textOf(id: string): string | undefined {
    const { store } = this.canvas;
    const found = store?.kind.annotations?.list(store.model()).find((one) => one.id === id);
    return found?.type === 'note' ? found.text : undefined;
  }
}
