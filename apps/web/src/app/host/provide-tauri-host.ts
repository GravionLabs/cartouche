import {
  effect,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DocumentRegistry, HOST } from '@gravionlabs/cartouche-editor';
import { BrowserHost } from './browser-host';
import { type DesktopCommands, tauriCommands } from './tauri-commands';
import { TauriHost } from './tauri-host';

/**
 * The {@link TauriHost} as the host, and the news for the Rust part whether closing the app has to
 * ask first.
 */
export function provideTauriHost(
  commands: DesktopCommands = tauriCommands(),
): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOST, useFactory: () => new TauriHost(commands, inject(BrowserHost)) },
    provideEnvironmentInitializer(() => {
      const registry = inject(DocumentRegistry);
      effect(() => {
        commands.setUnsaved(registry.anyDirty()).catch((error: unknown) => console.error(error));
      });
    }),
  ]);
}
