import type { Provider } from '@angular/core';
import { DemoNotice } from './demo-notice';
import { DEMO_NOTICE } from './demo-notice-token';

/** The `demo` build, which the public site uses: the app says that it is a demo. */
export const demoProviders: readonly Provider[] = [{ provide: DEMO_NOTICE, useValue: DemoNotice }];
