import { InjectionToken, type Type } from '@angular/core';

/** The id of the settings tab among the ids of the tabs; no document has it. */
export const SETTINGS_TAB_ID = 'settings';

/**
 * A tab that is no document, with a component of the program: the settings. A program that has them
 * provides this token; without it there is no such tab, command or shortcut.
 */
export interface SettingsTab {
  /** The name on the tab. */
  readonly label: string;
  /** Loads the component that the tab shows, a chunk of its own. */
  load(): Promise<Type<unknown>>;
}

export const SETTINGS_TAB = new InjectionToken<SettingsTab | null>('SettingsTab', {
  providedIn: 'root',
  factory: () => null,
});
