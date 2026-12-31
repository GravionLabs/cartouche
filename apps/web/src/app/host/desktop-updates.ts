import { DOCUMENT } from '@angular/common';
import {
  effect,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  signal,
} from '@angular/core';
import { DocumentRegistry } from '@gravionlabs/cartouche-editor';
import {
  HX_UPDATE_BACKEND,
  HX_UPDATE_BEFORE_INSTALL,
  type HxUpdateBackend,
  HxUpdateService,
} from '@gravionlabs/helix-app';
import { defaultUpdateBackend } from '@gravionlabs/helix-tauri';
import { DESKTOP_UPDATES } from './updates-offered';

/** Why the update may not be installed now; `null` when it may. */
export function installRefusal(unsaved: boolean, consented: boolean): string | null {
  if (!consented) return 'An update is only installed on request.';
  if (unsaved) return 'Save or close the unsaved documents first, then try again.';
  return null;
}

/** An updater whose failed look is, while {@link quietly} runs it, the answer "no update". */
export class QuietStartBackend implements HxUpdateBackend {
  private quiet = false;

  constructor(private readonly updater: HxUpdateBackend) {}

  /** `look` has to call {@link check} before it returns, as `HxUpdateService.start` does. */
  quietly<T>(look: () => T): T {
    this.quiet = true;
    try {
      return look();
    } finally {
      this.quiet = false;
    }
  }

  async check() {
    const quiet = this.quiet;
    try {
      return await this.updater.check();
    } catch (error) {
      if (!quiet) throw error;
      console.warn('No look for an update at the start:', error);
      return null;
    }
  }

  install(onProgress?: (percent: number | null) => void): Promise<void> {
    return this.updater.install(onProgress);
  }

  relaunch(): Promise<void> {
    return this.updater.relaunch();
  }
}

/**
 * The updates of the desktop app, through the plugin of Helix. It looks once at the start and on
 * request, only where `offered` answers `true`, and installs only when asked to, never with unsaved
 * documents. While it installs the page takes no input, as the app then restarts.
 */
export function provideDesktopUpdates(
  offered: () => Promise<boolean>,
  updater: HxUpdateBackend = defaultUpdateBackend(),
): EnvironmentProviders {
  const backend = new QuietStartBackend(updater);
  const shown = signal(false);
  return makeEnvironmentProviders([
    { provide: DESKTOP_UPDATES, useValue: shown.asReadonly() },
    { provide: HX_UPDATE_BACKEND, useValue: backend },
    {
      provide: HX_UPDATE_BEFORE_INSTALL,
      useFactory: () => {
        const registry = inject(DocumentRegistry);
        // Only the button "Install and restart" leads here: that is the consent.
        return () => {
          const refusal = installRefusal(registry.anyDirty(), true);
          if (refusal) throw new Error(refusal);
        };
      },
    },
    provideEnvironmentInitializer(() => {
      const service = inject(HxUpdateService);
      const page = inject(DOCUMENT);
      // An edit made during the download would be lost at the restart.
      effect((onCleanup) => {
        if (service.state().status !== 'installing') return;
        const swallow = (event: Event) => event.stopImmediatePropagation();
        const view = page.defaultView;
        view?.addEventListener('keydown', swallow, true);
        page.body.inert = true;
        onCleanup(() => {
          view?.removeEventListener('keydown', swallow, true);
          page.body.inert = false;
        });
      });
      offered()
        .then(async (yes) => {
          if (!yes) return;
          shown.set(true);
          await backend.quietly(() => service.start());
        })
        .catch((error: unknown) => console.error(error));
    }),
  ]);
}
