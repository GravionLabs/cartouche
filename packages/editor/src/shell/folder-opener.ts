import { InjectionToken } from '@angular/core';

/**
 * Lets the user open a folder of diagrams. A program that shows one provides this token; with a host
 * that has `folders` the start page and the commands then offer "Open Folder…".
 */
export interface FolderOpener {
  openFolder(): void;
}

export const FOLDER_OPENER = new InjectionToken<FolderOpener | null>('FolderOpener', {
  providedIn: 'root',
  factory: () => null,
});
