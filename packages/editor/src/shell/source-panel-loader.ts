import { InjectionToken, type Type } from '@angular/core';

/** Loads the source panel, a chunk of its own. A token, so that tests can let it fail. */
export const SOURCE_PANEL = new InjectionToken<() => Promise<Type<unknown>>>('SourcePanel', {
  providedIn: 'root',
  factory: () => () => import('../source/source-panel').then((m) => m.SourcePanel),
});
