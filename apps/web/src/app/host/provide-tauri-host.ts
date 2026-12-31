import {
  computed,
  effect,
  type EnvironmentProviders,
  inject,
  Injector,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import {
  AppErrors,
  CanvasControls,
  DocumentFiles,
  DocumentRegistry,
  HOST,
} from '@gravionlabs/cartouche-editor';
import { HxUpdateService } from '@gravionlabs/helix-app';
import { windowTitle } from '../window-title';
import { BrowserHost } from './browser-host';
import { provideDesktopUpdates } from './desktop-updates';
import { type DesktopCommands, tauriCommands } from './tauri-commands';
import { TauriHost } from './tauri-host';

/**
 * The {@link TauriHost} as the host, and the news for the Rust part: the title of the window,
 * whether closing the app has to ask first, and which files the canvas has drawn.
 */
export function provideTauriHost(
  commands: DesktopCommands = tauriCommands(),
): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: HOST,
      useFactory: () => {
        // Looked up at the click: the service of the updates needs the documents, which need the host.
        const injector = inject(Injector);
        const installing = () => injector.get(HxUpdateService).state().status === 'installing';
        return new TauriHost(ignoringMenuWhile(installing, commands), inject(BrowserHost));
      },
    },
    provideDesktopUpdates(() => commands.updatesItself()),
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
      reportShownFiles(commands);
    }),
  ]);
}

/** The native menu is outside the page, so what makes the page take no input does not stop it. */
function ignoringMenuWhile(busy: () => boolean, commands: DesktopCommands): DesktopCommands {
  return {
    ...commands,
    watchMenu: (clicked) => commands.watchMenu((id) => (busy() ? undefined : clicked(id))),
  };
}

/**
 * Tells the Rust part, once for each file, that the canvas has drawn its elements. Not after an
 * error: the check of the start of the app takes this for a success.
 */
function reportShownFiles(commands: DesktopCommands): void {
  const registry = inject(DocumentRegistry);
  const errors = inject(AppErrors);
  const files = inject(DocumentFiles);
  const reported = new Set<string>();
  effect(() => {
    const document = registry.active();
    const key = document?.store.file()?.key;
    if (!document || key === undefined || reported.has(key)) return;
    if (errors.current() || files.messages().length > 0) return;
    const canvas = document.injector.get(CanvasControls).canvas();
    // A canvas without elements is also shown, but shows nothing of a document.
    if (!canvas?.shown() || canvas.places().size === 0) return;
    reported.add(key);
    commands.reportShown(Number(key)).catch((error: unknown) => console.error(error));
  });
}
