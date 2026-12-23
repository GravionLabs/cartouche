export const LAST_KIND_STORAGE_KEY = 'cartouche-new-kind';

/** The id of the kind a document was last made of in the dialog of New, on this device. */
export function readLastKind(): string | null {
  try {
    return localStorage.getItem(LAST_KIND_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberLastKind(id: string): void {
  try {
    localStorage.setItem(LAST_KIND_STORAGE_KEY, id);
  } catch {
    // The dialog then opens with the first kind.
  }
}
