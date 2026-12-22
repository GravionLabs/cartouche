import { InjectionToken, type Type } from '@angular/core';

/**
 * The notice of the demo, which the app shows under its errors. Null unless the demo build provides
 * it, so that no other build contains it.
 */
export const DEMO_NOTICE = new InjectionToken<Type<unknown> | null>('DemoNotice', {
  factory: () => null,
});
