import { InjectionToken, type Type } from '@angular/core';

/** Loads the command palette with what it needs of Helix; a token, so that a test can let it fail. */
export const COMMAND_PALETTE = new InjectionToken<() => Promise<Type<unknown>>>('CommandPalette', {
  providedIn: 'root',
  factory: () => () => import('./command-palette').then((m) => m.CommandPalette),
});
