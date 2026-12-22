import { InjectionToken } from '@angular/core';
import type { Host } from './host';

/** The host of the program; each app provides its own (ADR 0003). */
export const HOST = new InjectionToken<Host>('Host');
