import { Injectable, InjectionToken, signal } from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';

// What the editor shows of a document beyond its content. Both live in the injector of the document,
// so they survive the editor being created anew on every change of tab. None is part of the document;
// `ViewportStore` keeps the viewport over a restart.

/** The selected elements of a document, by their ids. */
@Injectable()
export class Selection {
  private readonly selected = signal<readonly string[]>([]);
  readonly ids = this.selected.asReadonly();

  set(ids: readonly string[]): void {
    this.selected.set([...ids]);
  }

  clear(): void {
    this.selected.set([]);
  }
}

/**
 * The elements of a document whose branches are folded away, by their ids. Part of the view only:
 * no file, undo step or export knows it.
 */
@Injectable()
export class FoldedBranches {
  private readonly folded = signal<ReadonlySet<string>>(new Set());
  readonly ids = this.folded.asReadonly();

  fold(id: string): void {
    this.folded.update((ids) => new Set([...ids, id]));
  }

  unfold(ids: readonly string[]): void {
    const before = this.folded();
    const after = new Set(before);
    for (const id of ids) after.delete(id);
    if (after.size < before.size) this.folded.set(after);
  }
}

/**
 * By id, where the elements of a document are drawn, for a kind whose view shows less than the
 * layout of its kind, as with folded branches. Provided by the module of such a kind.
 */
export const SHOWN_ELEMENTS = new InjectionToken<() => ReadonlyMap<string, Rect>>(
  'cx.shown-elements',
);

export interface Viewport {
  readonly scale: number;
  readonly position: { readonly x: number; readonly y: number };
}

/**
 * Where the canvas of a document was left; `null` before it was first shown, unless the document was
 * restored with the viewport of an earlier run.
 */
@Injectable()
export class DocumentView {
  viewport: Viewport | null = null;

  /** Set while {@link viewport} is that of an earlier run and no canvas has judged it. */
  earlier = false;

  /** Set while a canvas shows the document: what it shows now, once it has drawn. */
  live: (() => Viewport | undefined) | null = null;

  /** Told when a canvas that is left has written {@link viewport}. */
  left: (() => void) | null = null;
}

/**
 * A text of the source panel that says more than the model, e.g. one that is not valid, so that it
 * is there again after a change of tab. It holds only as long as the model and the schema line are the same.
 */
@Injectable()
export class SourceDraft {
  kept: {
    readonly text: string;
    readonly model: unknown;
    /** The schema line the document had beside the model. */
    readonly schemaLine: string | null;
    /** Set when the text is not valid, so that the model has nothing of what was typed. */
    readonly invalid?: boolean;
  } | null = null;

  /** Set while the source panel shows the document: its text, if the model does not say it. */
  unapplied: (() => string | undefined) | null = null;

  /** Whether text was typed that `model` does not say, as it is not valid or not read yet. */
  waits(model: unknown): boolean {
    if (this.unapplied) return this.unapplied() !== undefined;
    return this.kept?.invalid === true && this.kept.model === model;
  }
}
