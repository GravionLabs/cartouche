import { Injectable, signal } from '@angular/core';

// What the editor shows of a document beyond its content. Both live in the injector of the document,
// so they survive the editor being created anew on every change of tab. Neither is saved.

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

/** Where the canvas of a document was left; `null` before it was first shown. */
@Injectable()
export class DocumentView {
  viewport: Viewport | null = null;
}
