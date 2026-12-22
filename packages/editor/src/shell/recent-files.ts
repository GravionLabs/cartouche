import { inject, Injectable, signal } from '@angular/core';
import type { RecentFile } from '../host/host';
import { HOST } from '../host/host-token';

/** The recent files of the host, for the menu and the empty page; none for a host without them. */
@Injectable({ providedIn: 'root' })
export class RecentFiles {
  private readonly host = inject(HOST);
  private readonly list = signal<readonly RecentFile[]>([]);
  readonly files = this.list.asReadonly();

  /** Asks the host again: after a file was opened or saved. */
  async refresh(): Promise<void> {
    if (!this.host.abilities.has('recent-files')) return;
    try {
      this.list.set(await this.host.recentFiles());
    } catch (error) {
      // The list is a comfort: without it everything else works.
      console.error(error);
    }
  }
}
