import type { DeviceStorage } from '../documents/device-storage';

/** Where the kind of the last new document is remembered on this device. */
export const LAST_KIND_STORAGE_KEY = 'cartouche-new-kind';

/** The id of the kind a document was last created of; `null` without one. */
export function lastKind(storage: DeviceStorage): string | null {
  return storage.read(LAST_KIND_STORAGE_KEY);
}

export function rememberKind(storage: DeviceStorage, id: string): void {
  storage.write(LAST_KIND_STORAGE_KEY, id);
}
