import { InjectionToken, type Type } from '@angular/core';

/** Loads the dialog for new documents, a chunk of its own. A token, so that tests can let it fail. */
export const NEW_DIALOG = new InjectionToken<() => Promise<Type<unknown>>>('NewDialog', {
  providedIn: 'root',
  factory: () => () => import('./new-dialog').then((m) => m.NewDialog),
});
