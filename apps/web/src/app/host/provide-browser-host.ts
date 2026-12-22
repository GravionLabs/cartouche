import {
  DOCUMENT,
  effect,
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { DocumentRegistry, HOST } from '@gravionlabs/cartouche-editor';
import { BrowserHost } from './browser-host';

/**
 * The {@link BrowserHost} as the host, and the question of the browser before a page with unsaved
 * changes is left. A program that replaces `HOST` gets no question: its host asks by itself.
 */
export function provideBrowserHost(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOST, useExisting: BrowserHost },
    provideEnvironmentInitializer(() => {
      if (inject(HOST) instanceof BrowserHost) askBeforeLeaving();
    }),
  ]);
}

/**
 * Listens only while a document has changes, as a `beforeunload` listener can keep the page out of
 * the cache for going back.
 */
function askBeforeLeaving(): void {
  const registry = inject(DocumentRegistry);
  const view = inject(DOCUMENT).defaultView;
  effect((onCleanup) => {
    if (!view || !registry.anyDirty()) return;
    view.addEventListener('beforeunload', ask);
    onCleanup(() => view.removeEventListener('beforeunload', ask));
  });
}

function ask(event: BeforeUnloadEvent): void {
  event.preventDefault();
}
