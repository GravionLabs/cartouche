import type { Provider } from '@angular/core';
import { DeviceStorage } from '../documents/device-storage';

/** What a spec remembers, in memory: of its own, and kept over a reset of the testing module. */
export class MemoryStorage implements Pick<DeviceStorage, 'read' | 'write'> {
  readonly values = new Map<string, string>();

  read(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  write(key: string, value: string): void {
    this.values.set(key, value);
  }
}

export function provideMemoryStorage(storage = new MemoryStorage()): Provider {
  return { provide: DeviceStorage, useValue: storage };
}
