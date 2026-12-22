import { Injectable } from '@angular/core';

/** A key that the page and the native menu both hear of arrives at both within this time. */
export const SAME_PRESS = 200;

/**
 * Keeps a command from running twice for one press of its keys, once by the page and once by the
 * native menu: which of the two hears a key, or both, differs between systems.
 */
@Injectable({ providedIn: 'root' })
export class KeyRuns {
  private readonly last = new Map<string, { source: 'key' | 'menu'; at: number }>();

  /** Whether the command may run; `false` when the other source has just run it. */
  claim(id: string, source: 'key' | 'menu'): boolean {
    const at = performance.now();
    const before = this.last.get(id);
    if (before && before.source !== source && at - before.at < SAME_PRESS) return false;
    this.last.set(id, { source, at });
    return true;
  }
}
