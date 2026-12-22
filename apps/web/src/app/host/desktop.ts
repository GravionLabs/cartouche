import type { EnvironmentProviders } from '@angular/core';

/**
 * What the app adds inside the desktop app: its host, whose code a browser never loads. `view` is
 * the window, which Tauri marks.
 */
export async function desktopProviders(
  view: object,
  load = () => import('./provide-tauri-host'),
): Promise<EnvironmentProviders[]> {
  if (!('__TAURI_INTERNALS__' in view)) return [];
  return [(await load()).provideTauriHost()];
}
