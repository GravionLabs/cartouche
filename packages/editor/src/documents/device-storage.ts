import { DOCUMENT, inject, Service } from '@angular/core';

/**
 * What is remembered on this device: texts by key, in the storage of the window of the document. A
 * storage that is blocked, full or missing reads as nothing and loses what is written, without an
 * error; what a missing value means is for the user of it to say.
 */
@Service()
export class DeviceStorage {
  private readonly window = inject(DOCUMENT).defaultView;

  read(key: string): string | null {
    try {
      return this.storage()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  write(key: string, value: string): void {
    try {
      this.storage()?.setItem(key, value);
    } catch {
      // The value is lost, as said above.
    }
  }

  /** May throw: a browser that blocks storing does so already on access. */
  private storage(): Storage | undefined {
    // The one place that reaches the storage of the browser.
    // oxlint-disable-next-line no-restricted-properties
    return this.window?.localStorage;
  }
}
