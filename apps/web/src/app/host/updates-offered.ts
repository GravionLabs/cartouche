import { InjectionToken, type Signal, signal } from '@angular/core';

/** Whether the app offers updates of itself: only the desktop app, where it can install them. */
export const DESKTOP_UPDATES = new InjectionToken<Signal<boolean>>('DesktopUpdates', {
  factory: () => signal(false),
});
