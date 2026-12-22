import { InjectionToken } from '@angular/core';

/**
 * What the demo opens when a start has no other content. Null unless the demo build provides it, so
 * that every other build starts empty.
 */
export const DEMO_START = new InjectionToken<(() => Promise<void>) | null>('DemoStart', {
  factory: () => null,
});
