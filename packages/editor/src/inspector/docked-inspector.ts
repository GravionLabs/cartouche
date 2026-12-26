import { InjectionToken } from '@angular/core';

/**
 * True for an inspector that is docked beside the canvas instead of floating over it, so that its
 * frame covers no part of the canvas.
 */
export const DOCKED_INSPECTOR = new InjectionToken<boolean>('cx.docked-inspector');
