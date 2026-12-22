import type { Provider } from '@angular/core';
import { DemoNotice } from './demo-notice';
import { demoStart } from './demo-start';
import { DEMO_NOTICE } from './demo-notice-token';
import { DEMO_START } from './demo-start-token';

/**
 * The `demo` build, which the public site uses: the app says that it is a demo and starts with
 * sample diagrams.
 */
export const demoProviders: readonly Provider[] = [
  { provide: DEMO_NOTICE, useValue: DemoNotice },
  { provide: DEMO_START, useFactory: demoStart },
];
