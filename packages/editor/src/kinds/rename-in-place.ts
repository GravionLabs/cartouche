// Renaming an element where its name is drawn, for whatever kind has a canvas: F2 or a double click
// shows a field, which `cx-rename-field` draws.
import { DOCUMENT, effect, inject, signal } from '@angular/core';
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
  /** Why the typed text cannot be taken; nothing when it can. The field then stays and says why. */
  refusal?(model: M, id: string, name: string): string | undefined;
  /** What is told where the text that is typed is no name. */
  readonly messages?: { kept(id: string): string; named(id: string): string };
  /**
   * Takes away an element that was just added, which Escape leaves without a name of its own; it
   * tells of it. Without it the element stays, with the name it got.
   */
  drop?(id: string): void;
  /** Which of the added elements `drop` takes away; without it, all. */
  drops?(id: string): boolean;
  /** Takes the focus back from a field that is outside the diagram. */
  back?(): HTMLElement | null;
}

export class RenameInPlace<M> {
  private readonly document = inject(DOCUMENT);
  private readonly editing = signal<string | undefined>(undefined);
  /** The element whose name is being typed on the canvas. */
  readonly renaming = this.editing.asReadonly();
  private readonly refused = signal<string | undefined>(undefined);
  /** Why the text that was to be kept is not taken; until the text is typed in again. */
  readonly error = this.refused.asReadonly();

  /** The model right after an element was added by key: its name then belongs to the same step. */
  private added: M | undefined;
  private addedId: string | undefined;
  /** What follows when Enter has kept the name of the element that was added. */
  private followUp: (() => void) | undefined;

  constructor(private readonly of: RenameCanvas<M>) {
    // An element that is deleted takes its field with it: undo brings back the element alone.
    effect(() => {
      const id = this.editing();
      if (id === undefined || this.of.has(id)) return;
      this.editing.set(undefined);
      this.added = undefined;
    });
  }

  /**
   * For N: adds an element beside the one that is selected, if it is the only one, and names it; see
   * {@link addFrom}.
   */
  addBeside(
    add: (model: M, beside: string) => { diagram: M; id?: string },
    told?: (name: string, other: string, beside: string) => string,
  ): void {
    const [beside, ...more] = this.of.selection.ids();
    if (beside === undefined || more.length > 0) return;
    this.addFrom(beside, add, told);
  }

  /**
   * Adds an element from the one `beside`, selects it, and names it where it has a name. `add` adds
   * it, as `DocumentStore.apply` takes a change; it gives no id when nothing can be added there. The
   * element `beside` may be one without a name. `told` says what was added, without a final
   * period.
   */
  addFrom(
    beside: string,
    add: (model: M, beside: string) => { diagram: M; id?: string },
    told: (name: string, other: string, beside: string) => string = (name, other) =>
      `${name} added beside ${other}`,
  ): void {
    let id: string | undefined;
    this.of.store.apply((model) => {
      const result = add(model, beside);
      id = result.id;
      return result.diagram;
    });
    if (id === undefined) return;
    this.of.selection.set([id]);
    this.of.canvas().revealWhenDrawn(this.of.areaOf(id));
    const text = told(this.of.nameOf(id), this.of.nameOf(beside), beside);
    if (!this.of.has(id)) {
      this.of.announce(text);
      return;
    }
    this.nameAdded(id);
    this.of.announce(`${text}. Type its name, then press Enter.`);
  }

  /**
   * Shows the field of an element that was just added, so that naming it is part of adding it.
   * `followUp` runs when Enter keeps what was typed, not when the field is left or given up.
   */
  nameAdded(id: string, followUp?: () => void): void {
    this.followUp = followUp;
    this.added = this.of.store.model();
    this.addedId = id;
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.of.canvas().afterSorted(() => this.show(id));
  }

  /** As {@link nameAdded}, for an element that may be one without a name. */
  nameIfNamed(id: string): void {
    if (this.of.has(id)) this.nameAdded(id);
  }

  /** What is named next was not just added. */
  forgetAdded(): void {
    this.added = undefined;
  }

  /** Whether the element has a name to edit, as F2 does. */
  can(id: string): boolean {
    return this.of.has(id);
  }

  /** What F2 does to this element, for the context menu. */
  start(id: string): void {
    if (!this.of.store.locked() && this.of.has(id)) this.edit(id);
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
    this.followUp = undefined;
    this.of.canvas().reveal(this.of.areaOf(id), false);
    this.show(id);
  }

  private show(id: string): void {
    this.refused.set(undefined);
    this.editing.set(id);
  }

  /** The text of the field changed: what was wrong with it may not be any more. */
  onFieldInput(): void {
    this.refused.set(undefined);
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
    const back =
      field.closest<HTMLElement>('.f-group') ??
      field.closest<HTMLElement>('f-flow') ??
      this.of.back?.();
    // Before the commit, which forgets it.
    const next = event.key === 'Enter' && this.editing() === id ? this.followUp : undefined;
    if (event.key === 'Escape') this.escape(id);
    else if (!this.commit(id, field.value)) return;
    back?.focus({ preventScroll: true });
    next?.();
  }

  /** As {@link commit}, but the field stays. */
  preview(id: string, name: string): void {
    this.of.store.apply((model) => this.of.rename(model, id, name));
  }

  /** Leaving the field keeps what can be taken, else the old text. */
  leave(id: string, name: string): void {
    if (this.editing() === id && !this.commit(id, name)) this.cancel(id);
  }

  private escape(id: string): void {
    // Only while nothing else has happened since the element was added.
    const unnamed = this.addedId === id && this.added === this.of.store.model();
    if (!unnamed || !this.of.drop || this.of.drops?.(id) === false) {
      this.cancel(id);
      return;
    }
    this.editing.set(undefined);
    this.added = undefined;
    this.of.drop(id);
  }

  private cancel(id: string): void {
    this.editing.set(undefined);
    this.added = undefined;
    this.of.announce(this.of.messages?.kept(id) ?? `Name kept: ${this.of.nameOf(id)}`);
  }

  /** Whether the text was taken; else the field stays, with the error. */
  commit(id: string, name: string): boolean {
    if (this.editing() !== id) return true;
    const error = this.of.refusal?.(this.of.store.model(), id, name);
    this.refused.set(error);
    if (error !== undefined) return false;
    this.editing.set(undefined);
    this.followUp = undefined;
    const change = (model: M) => this.of.rename(model, id, name);
    // Only while nothing else has happened since the element was added.
    if (this.added === this.of.store.model()) this.of.store.amend(change);
    else this.of.store.apply(change);
    this.added = undefined;
    this.of.announce(this.of.messages?.named(id) ?? `Named ${this.of.nameOf(id)}`);
    return true;
  }
}
