import {
  computed,
  effect,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DocumentRegistry, HOST } from '@gravionlabs/cartouche-editor';
import { windowTitle } from '../window-title';
import { BrowserHost } from './browser-host';
import { type DesktopCommands, tauriCommands } from './tauri-commands';
import { TauriHost } from './tauri-host';

/**
 * The {@link TauriHost} as the host, and the news for the Rust part: the title of the window, and
 * whether closing the app has to ask first.
 */
export function provideTauriHost(
  commands: DesktopCommands = tauriCommands(),
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOST, useFactory: () => new TauriHost(commands, inject(BrowserHost)) },
    provideEnvironmentInitializer(() => {
      const registry = inject(DocumentRegistry);
      // A computed, so that the window is only told of a title that differs.
      const title = computed(() => windowTitle(registry.active()));
      effect(() => {
        commands.setTitle(title()).catch((error: unknown) => console.error(error));
      });
      effect(() => {
        commands.setUnsaved(registry.anyDirty()).catch((error: unknown) => console.error(error));
      });
    }),
  ]);
}
