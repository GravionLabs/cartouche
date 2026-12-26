import type { OpenDocument } from '@gravionlabs/cartouche-editor';

const APP = 'Cartouche';

/** Names the document shown, with `•` while it is unsaved; the title of the page and the window. */
export function windowTitle(document: OpenDocument | null): string {
  if (!document) return APP;
  const unsaved = document.store.dirty() ? '• ' : '';
  return `${unsaved}${document.store.name()} — ${APP}`;
}
