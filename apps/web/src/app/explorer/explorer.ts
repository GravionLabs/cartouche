import { computed, inject, Injectable, signal } from '@angular/core';
import {
  DocumentFiles,
  DocumentRegistry,
  type DiagramEditorKind,
  EDITOR_KINDS,
  type FileEntry,
  fileEnding,
  fileNameProblem,
  FileWatch,
  type FolderListing,
  type FolderOpener,
  type FolderRef,
  HOST,
  HostError,
  NewDocuments,
  withEnding,
} from '@gravionlabs/cartouche-editor';
import { type Place, places, type TreeEntry, withFile } from './explorer-tree';

/** What the tree says of an open file. */
export interface Marks {
  readonly unsaved: boolean;
  /** What others did to the file. */
  readonly outside?: 'changed' | 'deleted';
}

/**
 * The folder of the view "Explorer" and what is listed in it (ADR 0020). One listing runs at a time,
 * and a request during it leads to one more afterwards. At the start it takes the folder the host
 * kept. A host without the ability `folders` makes this do nothing.
 */
@Injectable({ providedIn: 'root' })
export class Explorer implements FolderOpener {
  private readonly host = inject(HOST);
  private readonly registry = inject(DocumentRegistry);
  private readonly files = inject(DocumentFiles);
  private readonly watch = inject(FileWatch);
  private readonly newDocuments = inject(NewDocuments);
  private readonly patterns = [
    ...new Set(inject(EDITOR_KINDS).flatMap(({ filePatterns }) => filePatterns)),
  ];

  readonly available = this.host.abilities.has('folders');
  /** Whether listed files can be renamed and deleted. */
  readonly editable = this.host.abilities.has('folder-edit');

  private readonly chosen = signal<FolderRef | null>(null);
  readonly folder = this.chosen.asReadonly();
  private readonly listed = signal<FolderListing | null>(null);
  /** `null` until the folder is listed for the first time. */
  readonly listing = this.listed.asReadonly();
  private readonly failed = signal<string | null>(null);
  /** Why the folder could not be opened or listed. */
  readonly error = this.failed.asReadonly();
  private readonly wanted = signal(0);
  /** Goes up when the view is to be shown, as after "Open Folder…" from the menu. */
  readonly shows = this.wanted.asReadonly();

  private choosing = false;
  private running: Promise<void> | null = null;
  private again = false;
  /** Where each file listed in this folder was, also one that is gone by now. */
  private known = new Map<string, Place>();

  /** The key of the file of the document shown. */
  readonly activeKey = computed(() => this.registry.active()?.store.file()?.key ?? null);

  /** The marks of the open files, by their keys. */
  readonly marks = computed(() => {
    const changes = this.watch.changes();
    const marks = new Map<string, Marks>();
    for (const { id, store } of this.registry.documents()) {
      const key = store.file()?.key;
      if (key === undefined) continue;
      const outside = this.watch.deleted(id) ? 'deleted' : changes.get(id);
      const unsaved = store.dirty();
      if (unsaved || outside) marks.set(key, { unsaved, outside });
    }
    return marks;
  });

  /** What the tree shows: the listing, and the open files that were deleted. */
  readonly entries = computed<readonly TreeEntry[]>(() => {
    const listing = this.listed();
    if (!listing) return [];
    const present = places(listing.root.entries);
    let entries: readonly TreeEntry[] = listing.root.entries;
    for (const [key, { outside }] of this.marks()) {
      const place = this.known.get(key);
      if (outside === 'deleted' && place && !present.has(key)) entries = withFile(entries, place);
    }
    return entries;
  });

  constructor() {
    if (!this.available) return;
    void this.host.lastFolder().then(
      (folder) => {
        // Not over one the user has opened meanwhile.
        if (folder && !this.folder()) this.show(folder);
      },
      (error: unknown) => console.error(error),
    );
  }

  /** Lets the user pick a folder; cancelling changes nothing. */
  openFolder(): void {
    if (this.choosing) return;
    this.choosing = true;
    void this.host
      .openFolder()
      .then(
        (folder) => {
          if (!folder) return;
          this.show(folder);
          this.wanted.update((count) => count + 1);
        },
        (error: unknown) => {
          console.error(error);
          this.failed.set(`The folder could not be opened: ${reason(error)}`);
          this.wanted.update((count) => count + 1);
        },
      )
      .finally(() => (this.choosing = false));
  }

  /** Lists the folder again. */
  refresh(): Promise<void> {
    if (!this.folder()) return Promise.resolve();
    if (this.running) this.again = true;
    else this.running = this.list().finally(() => (this.running = null));
    return this.running;
  }

  /** Shows the tab of a file, or opens it in one. */
  async open(file: FileEntry): Promise<void> {
    const open = this.registry.documents().find(({ store }) => store.file()?.key === file.key);
    if (open) return this.registry.activate(open.id);
    this.files.dismiss();
    try {
      await this.files.receive(await this.host.openEntry(file));
    } catch (error) {
      console.error(error);
      this.files.report(`"${file.name}" could not be opened: ${reason(error)}`);
      if (error instanceof HostError && error.code === 'not-found') await this.refresh();
    }
  }

  /**
   * A new, empty diagram of a kind in a folder of the listing, or in the chosen one, and opens it.
   * Resolves to why it was not made, or `null`.
   */
  async create(folder: FolderRef, editor: DiagramEditorKind, name: string): Promise<string | null> {
    const problem = await this.newDocuments.createFile(folder, editor, name, this.patterns);
    if (problem === null) await this.refresh();
    return problem;
  }

  /** The ending of a listed file, which a new name keeps. */
  ending({ name }: FileEntry): string {
    return fileEnding(name, this.patterns);
  }

  /** Gives a listed file the name `typed`, with its ending. Resolves to why not, or `null`. */
  async rename(file: FileEntry, typed: string): Promise<string | null> {
    const problem = fileNameProblem(typed);
    if (problem) return problem;
    const ending = this.ending(file);
    const name = withEnding(typed, ending);
    if (name.length === ending.length) return 'Give the file a name.';
    if (name === file.name) return null;
    try {
      await this.files.rename(file, name, this.patterns);
    } catch (error) {
      console.error(error);
      if (error instanceof HostError && error.code === 'not-found') await this.refresh();
      return reason(error);
    }
    await this.refresh();
    return null;
  }

  /**
   * Moves a listed file to the trash after a question, which names it and says when it has unsaved
   * changes. Why it could not be moved is reported, and nothing changes then.
   */
  async delete(file: FileEntry): Promise<void> {
    try {
      const unsaved = this.marks().get(file.key)?.unsaved;
      const answer = await this.host.confirm({
        title: 'Move to Trash',
        message: unsaved
          ? `Move "${file.name}" to the trash? It has unsaved changes, which its tab keeps.`
          : `Move "${file.name}" to the trash?`,
        // The first answer has the focus: cancelling is the default.
        answers: [
          { id: 'cancel', label: 'Cancel' },
          { id: 'trash', label: 'Move to Trash' },
        ],
      });
      if (answer !== 'trash') return;
      this.files.dismiss();
      await this.files.delete(file);
    } catch (error) {
      console.error(error);
      this.files.report(`"${file.name}" could not be moved to the trash: ${reason(error)}`);
      if (error instanceof HostError && error.code === 'not-found') await this.refresh();
      return;
    }
    await this.refresh();
  }

  private show(folder: FolderRef): void {
    this.chosen.set(folder);
    this.listed.set(null);
    this.failed.set(null);
    this.known = new Map();
    void this.refresh();
  }

  private async list(): Promise<void> {
    do {
      this.again = false;
      const folder = this.folder()!;
      try {
        const listing = await this.host.listFolder(folder, this.patterns);
        // Another folder was opened meanwhile; its listing follows.
        if (folder !== this.folder()) continue;
        this.known = places(listing.root.entries, [], this.known);
        this.listed.set(listing);
        this.failed.set(null);
      } catch (error) {
        if (folder !== this.folder()) continue;
        console.error(error);
        this.failed.set(`The folder could not be listed: ${reason(error)}`);
      }
    } while (this.again);
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
