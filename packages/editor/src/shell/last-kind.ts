/** Where the kind of the last new document is remembered on this device. */
export const LAST_KIND_STORAGE_KEY = 'cartouche-new-kind';

/** The id of the kind a document was last created of; `null` without one. */
export function lastKind(): string | null {
  try {
    return localStorage.getItem(LAST_KIND_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberKind(id: string): void {
  try {
    localStorage.setItem(LAST_KIND_STORAGE_KEY, id);
  } catch {
    // The dialog then opens with the first kind.
  }
}
