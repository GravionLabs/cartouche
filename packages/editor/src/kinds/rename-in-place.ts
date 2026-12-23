// Renaming an element where its name is drawn, for whatever kind has a canvas: F2 or a double click
// shows a field, which `cx-rename-field` draws.
import { DOCUMENT, inject, signal } from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';
import type { Canvas } from '../canvas/canvas';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import { mayRun, shortcutById, shortcutOf } from '../shortcuts/shortcuts';

const RENAME = shortcutById('rename')!;

/** What a canvas gives the renaming. */
export interface RenameCanvas<M> {
  readonly store: DocumentStore<M>;
  readonly selection: Selection;
  canvas(): Canvas;
  announce(message: string): void;
  /** Whether the id is that of an element with a name. */
  has(id: string): boolean;
  /** The name as it is told. */
  nameOf(id: string): string;
  /** Where the element is drawn. */
  areaOf(id: string): Rect;
  /** The model with the new name; the same model when the name is not taken. */
  rename(model: M, id: string, name: string): M;
}

export class RenameInPlace<M> {
  private readonly document = inject(DOCUMENT);
  private readonly editing = signal<string | undefined>(undefined);
  /** The element whose name is being typed on the canvas. */
  readonly renaming = this.editing.asReadonly();

  /** The model right after an element was added by key: its name then belongs to the same step. */
  private added: M | undefined;

  constructor(private readonly of: RenameCanvas<M>) {}

  /** Shows the field of an element that was just added, so that naming it is part of adding it. */
  nameAdded(id: string): void {
    this.added = this.of.store.model();
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.of.canvas().afterSorted(() => this.editing.set(id));
  }

  /** What is named next was not just added. */
  forgetAdded(): void {
    this.added = undefined;
  }

  /** For keys on the document: F2 names the selected element. */
  onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.of.selection.ids();
    if (id === undefined || more.length > 0 || !this.of.has(id)) return;
    event.preventDefault();
    this.edit(id);
  }

  /** A double click on a name does what F2 does to the selection. */
  at(event: MouseEvent, id: string): void {
    // f-flow zooms in on a double click outside a node, as on the name of a group.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.of.store.locked() || !this.of.canvas().doubleClicked()) return;
    this.of.selection.set([id]);
    this.edit(id);
  }

  private edit(id: string): void {
    this.of.canvas().reveal(this.of.areaOf(id), false);
    this.editing.set(id);
  }

  /** Enter and leaving the field keep the name, Escape does not; Shift+Enter breaks the line. */
  onFieldKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLTextAreaElement;
    // Save and Open go on to the editor, with the name as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.commit(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
    event.preventDefault();
    const back = field.closest<HTMLElement>('.f-group') ?? field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') this.commit(id, field.value);
    else {
      this.editing.set(undefined);
      this.added = undefined;
      this.of.announce(`Name kept: ${this.of.nameOf(id)}`);
    }
    back?.focus({ preventScroll: true });
  }

  /** As {@link commit}, but the field stays. */
  preview(id: string, name: string): void {
    this.of.store.apply((model) => this.of.rename(model, id, name));
  }

  commit(id: string, name: string): void {
    if (this.editing() !== id) return;
    this.editing.set(undefined);
    const change = (model: M) => this.of.rename(model, id, name);
    // Only while nothing else has happened since the element was added.
    if (this.added === this.of.store.model()) this.of.store.amend(change);
    else this.of.store.apply(change);
    this.added = undefined;
    this.of.announce(`Named ${this.of.nameOf(id)}`);
  }
}
