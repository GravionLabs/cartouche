// Inserting an element into a line, for whatever kind: the "+" on the selected one, the entry of the
// context menu, the menu of the types, and the naming of what was added.
import { computed, ElementRef, inject } from '@angular/core';
import type { Canvas } from '../canvas/canvas';
import { pointAlong } from '../canvas/canvas-lines';
import type { CanvasMenuEntry } from '../canvas/canvas-menu';
import type { CanvasConnection, CanvasOpenLine, CanvasPoint } from '../canvas/canvas-model';
import { GridPreference } from '../canvas/grid-preference';
import { ViewMode } from '../canvas/view-mode';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import type { NextElementMenu } from './next-element-menu';
import type { RenameInPlace } from './rename-in-place';

/** The element to add into a line. */
export interface Inserted<T extends string> {
  readonly type: T;
  /** The middle of the line. */
  readonly at: CanvasPoint;
  /** The gap of the grid the element goes on; unset without snapping. */
  readonly gap?: number;
}

/** What a canvas gives the inserting. */
export interface LineInsertCanvas<M, T extends string> {
  readonly store: DocumentStore<M>;
  readonly selection: Selection;
  readonly renaming: RenameInPlace<M>;
  canvas(): Canvas;
  menu(): NextElementMenu<T>;
  /** The lines as the canvas draws them. */
  lines(): readonly CanvasConnection[];
  /** The model with the element in the line; it gives no id when nothing changes. */
  insert(model: M, lineId: string, what: Inserted<T>): { diagram: M; id?: string };
}

/** Made in a field of the canvas component. */
export class LineInsert<M, T extends string> {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly viewMode = inject(ViewMode);
  private readonly grid = inject(GridPreference);

  constructor(private readonly of: LineInsertCanvas<M, T>) {}

  /** The line with the "+": the only one that is selected, where it may be changed. */
  readonly line = computed<string | undefined>(() => {
    const [id, ...more] = this.of.selection.ids();
    if (id === undefined || more.length > 0 || this.unchangeable()) return undefined;
    return this.of.lines().some((line) => line.id === id) ? id : undefined;
  });

  /** The entry of the context menu. */
  readonly entries = (ids: readonly string[]): readonly CanvasMenuEntry[] => {
    const id = this.line();
    return id === undefined || ids.length !== 1 || ids[0] !== id
      ? []
      : [{ label: 'Insert', run: (point) => this.open(id, point) }];
  };

  /** Opens the menu of the types at this point of the window. */
  open(lineId: string, point: CanvasPoint): void {
    const line = this.of.lines().find(({ id }) => id === lineId);
    if (!line?.path || this.unchangeable()) return;
    const at = pointAlong(line.path, 0.5);
    // The menu hands back what it was opened for: here the line stands where the source would.
    const flow = this.element.querySelector<HTMLElement>('f-flow')!;
    this.of.menu().open({ sourceId: lineId, at, point }, flow);
  }

  /** A type was chosen: adds the element, selects and names it, as one step of undo. */
  add({ sourceId: lineId, at }: CanvasOpenLine, type: T): void {
    // Also what has changed while the menu was open.
    if (this.unchangeable() || !this.of.lines().some(({ id }) => id === lineId)) return;
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    this.of.renaming.addFrom(
      lineId,
      (model) => this.of.insert(model, lineId, { type, at, gap }),
      (name) => `${name} inserted`,
    );
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.of.store.locked();
  }
}
