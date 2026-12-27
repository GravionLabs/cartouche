import { Injectable, signal } from '@angular/core';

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
 * is there again after a change of tab. It holds only as long as the model is the same.
 */
@Injectable()
export class SourceDraft {
  kept: {
    readonly text: string;
    readonly model: unknown;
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
