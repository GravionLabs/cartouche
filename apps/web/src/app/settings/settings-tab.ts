import type { Provider } from '@angular/core';
import { SETTINGS_TAB, type SettingsTab } from '@gravionlabs/cartouche-editor';

const TAB: SettingsTab = {
  label: 'Settings',
  load: () => import('./settings-page').then((m) => m.SettingsPage),
};

/** The settings of the web and desktop apps, a tab beside the documents, loaded when first shown. */
export function provideSettingsTab(): Provider {
  return { provide: SETTINGS_TAB, useValue: TAB };
}
