// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/grid-preference.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import { computed, Injectable, signal } from '@angular/core';

export const GRID_SIZES = ['dense', 'normal', 'wide'] as const;
export type GridSize = (typeof GRID_SIZES)[number];

/** The gap between two dots in canvas units. */
export const GRID_GAPS: Readonly<Record<GridSize, number>> = { dense: 10, normal: 20, wide: 40 };

export const GRID_STORAGE_KEY = 'cartouche-grid';
export const GRID_SIZE_STORAGE_KEY = 'cartouche-grid-size';
export const GRID_SNAP_STORAGE_KEY = 'cartouche-grid-snap';

/**
 * The grid of the canvas, shown or hidden, how dense, and whether a drag snaps to it: a choice of the
 * user on this device and no part of a file. All documents share it. Anything unreadable is a shown
 * grid of normal size without snapping.
 */
@Injectable({ providedIn: 'root' })
export class GridPreference {
  private readonly visible = signal(read(GRID_STORAGE_KEY) !== 'hidden');
  private readonly chosen = signal(readSize());
  private readonly snaps = signal(read(GRID_SNAP_STORAGE_KEY) === 'on');

  readonly shown = this.visible.asReadonly();
  readonly size = this.chosen.asReadonly();
  /** Whether a dragged element lands on the grid, also while that is hidden. */
  readonly snap = this.snaps.asReadonly();
  readonly gap = computed(() => GRID_GAPS[this.chosen()]);

  setShown(shown: boolean): void {
    this.visible.set(shown);
    remember(GRID_STORAGE_KEY, shown ? 'shown' : 'hidden');
  }

  setSize(size: GridSize): void {
    this.chosen.set(size);
    remember(GRID_SIZE_STORAGE_KEY, size);
  }

  setSnap(snap: boolean): void {
    this.snaps.set(snap);
    remember(GRID_SNAP_STORAGE_KEY, snap ? 'on' : 'off');
  }
}

function readSize(): GridSize {
  const value = read(GRID_SIZE_STORAGE_KEY);
  return GRID_SIZES.find((size) => size === value) ?? 'normal';
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The choice then holds until the page is closed.
  }
}
