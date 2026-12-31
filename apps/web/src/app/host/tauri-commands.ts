import { Channel, invoke } from '@tauri-apps/api/core';
import type { FileFilter } from '@gravionlabs/cartouche-editor';

/**
 * A file as the Rust part read it. It is named by `id`; only `openLinked` takes a path, the relative
 * one of a reference.
 */
export interface DesktopFile {
  readonly id: number;
  readonly name: string;
  readonly content: string;
  /** Tells this state of the file from another one. */
  readonly stamp: string;
  readonly readOnly: boolean;
  /** Where the file is, with the home folder as `~`; for display only. */
  readonly location: string;
}

export interface DesktopSaved {
  readonly id: number;
  readonly name: string;
  readonly stamp: string;
  /** As {@link DesktopFile.location}. */
  readonly location: string;
}

/** A file under its new name, which keeps its number. */
export interface DesktopRenamed {
  readonly id: number;
  readonly name: string;
  /** As {@link DesktopFile.location}. */
  readonly location: string;
}

/** A command of the editor as the native menu shows it. */
export interface DesktopMenuItem {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly enabled: boolean;
  readonly group: string;
}

/** A file of the recent ones; `id` says nothing about its path. */
export interface DesktopRecent {
  readonly id: string;
  readonly name: string;
}

/** A file tab, as `SessionFile` of the editor. */
export interface DesktopTab {
  readonly token: string;
  readonly draft?: string;
}

/** The file tabs as they were stored last; a token says nothing about its path. */
export interface DesktopSession {
  readonly files: readonly (DesktopTab & { readonly name: string })[];
  readonly active: string | null;
}

/** A folder the user chose; named by `id` like a file. */
export interface DesktopFolder {
  readonly id: number;
  readonly name: string;
}

export type DesktopEntry =
  | (DesktopFolder & {
      readonly kind: 'folder';
      readonly entries: readonly DesktopEntry[];
      readonly unreadable: boolean;
    })
  | { readonly kind: 'file'; readonly id: number; readonly name: string };

export interface DesktopListing {
  readonly root: Extract<DesktopEntry, { kind: 'folder' }>;
  /** The limits that were reached, when entries are left out. */
  readonly cut?: { readonly depth?: number; readonly entries?: number };
}

/** What a command fails with; the codes are those of `HostError`. */
export interface DesktopFailure {
  readonly code: string;
  readonly message: string;
}

export interface DesktopOutput {
  readonly name: string;
  readonly content: readonly number[];
}

/**
 * The commands of `apps/desktop`, the only way of the web part to the disk. A call fails with a
 * {@link DesktopFailure}.
 */
export interface DesktopCommands {
  /**
   * Shows the open dialog of the system; `null` when cancelled. A picked file that cannot be read is
   * a failure, whose message names it.
   */
  openFiles(
    filters: readonly FileFilter[],
    multiple: boolean,
  ): Promise<readonly (DesktopFile | DesktopFailure)[] | null>;
  /** The file as it is now; fails with `not-found` if it is gone. */
  readFile(id: number): Promise<DesktopFile>;
  /** Writes only if the file still has the stamp `expected`; `null` writes whatever is there. */
  saveFile(id: number, content: string, expected: string | null): Promise<DesktopSaved>;
  saveFileAs(suggestedName: string, content: string): Promise<DesktopSaved | null>;
  exportFiles(files: readonly DesktopOutput[]): Promise<boolean>;
  /** `null` when the file is gone. */
  fileStamp(id: number): Promise<string | null>;
  /** Calls `waiting` whenever there are files to take; registered once. */
  watchOpenRequests(waiting: () => void): Promise<void>;
  takeOpenRequests(): Promise<readonly (DesktopFile | DesktopFailure)[]>;
  copyText(text: string): Promise<void>;
  copyImage(png: readonly number[]): Promise<void>;
  /** Whether closing has to ask first. */
  setUnsaved(unsaved: boolean): Promise<void>;
  /** The newest first. */
  recentFiles(): Promise<readonly DesktopRecent[]>;
  /** Fails with `not-found` for a file that is gone, which is then off the list. */
  openRecent(id: string): Promise<DesktopFile>;
  /** The token of a file the user chose. */
  sessionToken(id: number): Promise<string>;
  readSession(): Promise<DesktopSession>;
  writeSession(files: readonly DesktopTab[], active: string | null): Promise<void>;
  /** A file of the session, by its token. */
  openSessionFile(token: string): Promise<DesktopFile>;
  /** Shows the folder dialog of the system; `null` when cancelled. */
  openFolder(): Promise<DesktopFolder | null>;
  /** The folder chosen last; `null` when none is kept or it is gone. */
  lastFolder(): Promise<DesktopFolder | null>;
  /** Refuses a pattern that is not one of the diagrams of the app. */
  listFolder(id: number, patterns: readonly string[]): Promise<DesktopListing>;
  /** A listed file, which then is a recent one. */
  openEntry(id: number): Promise<DesktopFile>;
  /** A new file in a folder; no file is replaced. */
  createFile(
    id: number,
    name: string,
    content: string,
    patterns: readonly string[],
  ): Promise<DesktopFile>;
  /** A new name for a listed file, which keeps its ending; no file is replaced. */
  renameFile(id: number, name: string, patterns: readonly string[]): Promise<DesktopRenamed>;
  deleteFile(id: number): Promise<void>;
  /** The diagram that the file `id` names by `path`, as written there; a recent file from then on. */
  openLinked(id: number, path: string, patterns: readonly string[]): Promise<DesktopFile>;
  /** Calls `clicked` with the id of a command chosen in the menu; registered once. */
  watchMenu(clicked: (id: string) => void): Promise<void>;
  setMenu(items: readonly DesktopMenuItem[]): Promise<void>;
  /** Shows the print dialog of the system for the window as it looks in print. */
  print(): Promise<void>;
  /** The title of the window. */
  setTitle(title: string): Promise<void>;
  /** The version of the desktop app. */
  appVersion(): Promise<string>;
  /** Whether this installation can update itself: not from a `.deb`, nor in the check of its start. */
  updatesItself(): Promise<boolean>;
  /** The canvas has drawn the elements of the file `id`, for the check of the start of the app. */
  reportShown(id: number): Promise<void>;
}

export function tauriCommands(): DesktopCommands {
  return {
    openFiles: (filters, multiple) => invoke('open_files', { filters, multiple }),
    readFile: (id) => invoke('read_file', { id }),
    saveFile: (id, content, expected) => invoke('save_file', { id, content, expected }),
    saveFileAs: (suggestedName, content) => invoke('save_file_as', { suggestedName, content }),
    exportFiles: (files) => invoke('export_files', { files }),
    fileStamp: (id) => invoke('file_stamp', { id }),
    watchOpenRequests: (waiting) => {
      const listener = new Channel<null>();
      listener.onmessage = () => waiting();
      return invoke('watch_open_requests', { listener });
    },
    takeOpenRequests: () => invoke('take_open_requests'),
    copyText: (text) => invoke('copy_text', { text }),
    copyImage: (png) => invoke('copy_image', { png }),
    setUnsaved: (unsaved) => invoke('set_unsaved', { unsaved }),
    recentFiles: () => invoke('recent_files'),
    openRecent: (id) => invoke('open_recent', { id }),
    sessionToken: (id) => invoke('session_token', { id }),
    readSession: () => invoke('read_session'),
    writeSession: (files, active) => invoke('write_session', { files, active }),
    openSessionFile: (token) => invoke('open_session_file', { token }),
    openFolder: () => invoke('open_folder'),
    lastFolder: () => invoke('last_folder'),
    listFolder: (id, patterns) => invoke('list_folder', { id, patterns }),
    openEntry: (id) => invoke('open_entry', { id }),
    createFile: (id, name, content, patterns) =>
      invoke('create_file', { id, name, content, patterns }),
    renameFile: (id, name, patterns) => invoke('rename_file', { id, name, patterns }),
    deleteFile: (id) => invoke('delete_file', { id }),
    openLinked: (id, path, patterns) => invoke('open_linked', { id, path, patterns }),
    watchMenu: (clicked) => {
      const listener = new Channel<string>();
      listener.onmessage = clicked;
      return invoke('watch_menu', { listener });
    },
    setMenu: (items) => invoke('set_menu', { items }),
    print: () => invoke('print_window'),
    setTitle: (title) => invoke('set_title', { title }),
    appVersion: () => invoke('app_version'),
    reportShown: (id) => invoke('report_shown', { id }),
    updatesItself: () => invoke('updates_itself'),
  };
}
