import { InjectionToken, type Type } from '@angular/core';

/** Loads the menus of the toolbar, one chunk. A token, so that tests can let it fail. */
export const TOOLBAR_MENUS = new InjectionToken<() => Promise<Type<unknown>>>('ToolbarMenus', {
  providedIn: 'root',
  factory: () => () => import('./toolbar-menus').then((m) => m.ToolbarMenus),
});

/** Loads the export menu, a chunk of its own. A token, so that tests can let it fail. */
export const EXPORT_MENU = new InjectionToken<() => Promise<Type<unknown>>>('ExportMenu', {
  providedIn: 'root',
  factory: () => () => import('./export-menu').then((m) => m.ExportMenu),
});
