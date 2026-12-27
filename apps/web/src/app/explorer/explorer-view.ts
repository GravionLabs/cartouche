import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  inputBinding,
  output,
  outputBinding,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  type FileEntry,
  type FolderRef,
  LazyPart,
  NEW_DIALOG,
  type NewChoice,
} from '@gravionlabs/cartouche-editor';
import {
  HxButton,
  HxMenu,
  type HxMenuItem,
  HxTree,
  type HxTreeNode,
  HxTreeNodeTemplate,
} from '@gravionlabs/helix-ui';
import { Explorer } from './explorer';
import { places, type TreeEntry } from './explorer-tree';
import { RenameDialog } from './rename-dialog';

/**
 * The view "Explorer" of the sidebar: the tree of the diagrams of a folder, with marks for open
 * files with unsaved changes and for those changed or deleted outside. The document shown is the
 * selected item. A click, Enter or the space bar opens a file, and opens or closes a folder.
 *
 * The context menu (right click, `Shift+F10` or the menu key) makes a new diagram in the folder it
 * is opened on, or beside the file, and renames or deletes a file where the host can; `F2` renames
 * and `Delete` deletes too.
 */
@Component({
  selector: 'app-explorer-view',
  imports: [HxButton, HxMenu, HxTree, HxTreeNodeTemplate, LazyPart, RenameDialog],
  host: { '(contextmenu)': 'menuAt($event)' },
  template: `
    <h2>Explorer</h2>
    <div class="actions">
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-open-folder
        (click)="explorer.openFolder()"
      >
        Open Folder…
      </button>
      @if (explorer.folder(); as root) {
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          data-new-file
          aria-haspopup="dialog"
          (click)="startNew(root)"
        >
          New Diagram…
        </button>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          data-refresh
          (click)="explorer.refresh()"
        >
          Refresh
        </button>
      }
    </div>
    @if (explorer.error(); as error) {
      <p role="alert">{{ error }}</p>
    }
    @if (explorer.folder(); as folder) {
      <h3>{{ folder.name }}</h3>
      @if (cut(); as cut) {
        <p role="status">{{ cut }}</p>
      }
      @if (nodes().length > 0) {
        <div (click)="clicked($event)" (keydown)="pressed($event)">
          <hx-tree [value]="nodes()" selectionMode="single" [ariaLabel]="folder.name">
            <ng-template hxTreeNode let-node>
              <span class="hx-tree-node-label" [class]="explorer.marks().get(node.key)?.outside">
                {{ node.label }}
              </span>
              @if (node.data.kind === 'folder' && node.data.unreadable) {
                <span class="note">(cannot be read)</span>
              }
              @if (explorer.marks().get(node.key); as marks) {
                <span class="marks">
                  @if (marks.outside; as outside) {
                    <span [attr.data-mark]="outside" aria-hidden="true">
                      {{ outside === 'deleted' ? '×' : '!' }}
                    </span>
                    <span class="hidden-text">
                      ({{ outside === 'deleted' ? 'deleted' : 'changed outside the editor' }})
                    </span>
                  }
                  @if (marks.unsaved) {
                    <span class="dot" data-mark="unsaved" aria-hidden="true"></span>
                    <span class="hidden-text">(unsaved changes)</span>
                  }
                </span>
              }
            </ng-template>
          </hx-tree>
        </div>
      } @else if (explorer.listing()) {
        <p>No diagrams in this folder.</p>
      } @else if (!explorer.error()) {
        <p role="status">Reading the folder…</p>
      }
    } @else {
      <p>No folder is open.</p>
    }
    <hx-menu popup ariaLabel="File actions" [model]="items()" />
    @if (creating()) {
      <cx-lazy
        [load]="newDialog"
        [bindings]="newBindings"
        message="The dialog could not be loaded."
      />
    }
    @if (renaming(); as file) {
      <app-rename-dialog
        [file]="file.name"
        [ending]="explorer.ending(file)"
        [refusal]="refusal()"
        (renamed)="rename(file, $event)"
        (closed)="close()"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      padding: var(--h-space-2);
      font-size: var(--h-font-size-sm);
    }
    h2,
    h3,
    p {
      margin: 0;
      padding: var(--h-space-1) var(--h-space-2);
      font-size: var(--h-font-size-sm);
      overflow-wrap: anywhere;
    }
    h3,
    p,
    .note {
      color: var(--h-text-muted-color);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--h-space-1);
    }
    .hx-tree-node-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .deleted {
      text-decoration: line-through;
    }
    .marks {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--h-space-1);
      margin-inline-start: auto;
      font-weight: 700;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--cx-unsaved-color);
    }
    .hidden-text {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerView {
  protected readonly explorer = inject(Explorer);
  private readonly tree = viewChild(HxTree);
  private revealed: string | null = null;

  /** A file was chosen. */
  readonly chosen = output();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly menu = viewChild.required(HxMenu);
  protected readonly items = signal<HxMenuItem[]>([]);
  /** The folder the new diagram goes to, while it is asked for. */
  protected readonly creating = signal<FolderRef | null>(null);
  protected readonly renaming = signal<FileEntry | null>(null);
  protected readonly refusal = signal<string | null>(null);
  /** While a file is made, renamed or deleted: a second press does nothing. */
  private busy = false;
  private returnTo: HTMLElement | null = null;

  protected readonly newDialog = inject(NEW_DIALOG);
  protected readonly newBindings = [
    inputBinding('named', () => true),
    inputBinding('refusal', () => this.refusal()),
    outputBinding<NewChoice>('chosen', (choice) => void this.create(choice)),
    outputBinding('closed', () => this.close()),
  ];

  protected readonly nodes = computed(() => toNodes(this.explorer.entries()));

  protected readonly cut = computed(() => {
    const cut = this.explorer.listing()?.cut;
    if (!cut) return null;
    const limits = [
      ...(cut.depth === undefined ? [] : [`${cut.depth} levels of folders`]),
      ...(cut.entries === undefined ? [] : [`${cut.entries} files and folders`]),
    ];
    return `Not all diagrams are shown: the list stops at ${limits.join(' and ')}.`;
  });

  constructor() {
    // After the rendering: before it the tree does not know new nodes, and does not expand them.
    afterRenderEffect(() => {
      const tree = this.tree();
      const key = this.explorer.activeKey();
      const entries = this.explorer.entries();
      if (!tree) return;
      untracked(() => {
        // Once for each document shown: a refresh leaves the folders as the user has them.
        const place = key === null ? undefined : places(entries).get(key);
        if (place && key !== this.revealed) {
          for (const folder of place.folders) tree.expand(folder.key);
        }
        this.revealed = place ? key : null;
        tree.selection.set(key);
      });
    });
  }

  protected clicked(event: Event): void {
    if ((event.target as Element).closest('.hx-tree-node-content')) this.choose(event);
  }

  protected pressed(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'F2') {
      const entry = this.entryAt(event.target as Element);
      if (entry?.kind !== 'file') return;
      event.preventDefault();
      // Not the diagram's key as well, which names its selected element; also where no file can be
      // renamed.
      event.stopPropagation();
      if (this.explorer.editable) this.startRename(entry, event.target as HTMLElement);
    }
    if (event.key === 'Delete') {
      const entry = this.entryAt(event.target as Element);
      if (!entry) return;
      event.preventDefault();
      // Not the diagram's key as well, which removes its selected element; also on a folder, and
      // where no file can be deleted.
      event.stopPropagation();
      if (entry.kind === 'file' && this.explorer.editable && !event.repeat) {
        void this.remove(entry, event.target as HTMLElement);
      }
    }
    if (event.key === 'Enter' || event.key === ' ') this.choose(event);
  }

  protected menuAt(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const root = this.explorer.folder();
    // A field of a dialog keeps the menu of the system.
    if (!root || target.closest('dialog, cx-lazy, app-rename-dialog')) return;
    event.preventDefault();
    const entry = this.entryAt(target);
    const file = entry?.kind === 'file' ? entry : null;
    const folder =
      entry?.kind === 'folder'
        ? entry
        : ((file && places(this.explorer.entries()).get(file.key)?.folders.at(-1)) ?? root);
    const origin = target.closest<HTMLElement>('[role=treeitem]') ?? target;
    // Run after the menu has given the focus back.
    const item = (label: string, run: () => void): HxMenuItem => ({
      label,
      command: () => queueMicrotask(run),
    });
    this.items.set([
      item('New Diagram…', () => this.startNew(folder, origin)),
      ...(file && this.explorer.editable
        ? [
            item('Rename…', () => this.startRename(file, origin)),
            item('Delete…', () => void this.remove(file, origin)),
          ]
        : []),
    ]);
    this.changes.detectChanges();
    const box = origin.getBoundingClientRect();
    const keyboard = event.clientX === 0 && event.clientY === 0;
    this.menu().showAt(
      keyboard ? { x: box.left, y: box.bottom } : { x: event.clientX, y: event.clientY },
      origin,
    );
  }

  protected startNew(folder: FolderRef, origin?: HTMLElement): void {
    this.returnTo = origin ?? (document.activeElement as HTMLElement | null);
    this.refusal.set(null);
    this.creating.set(folder);
  }

  private startRename(file: FileEntry, origin: HTMLElement): void {
    this.returnTo = origin;
    this.refusal.set(null);
    this.renaming.set(file);
  }

  private async remove(file: FileEntry, origin: HTMLElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.explorer.delete(file);
      // The focus goes back to the row, or to the first one when the row is gone.
      this.returnTo = origin;
      this.close();
    } finally {
      this.busy = false;
    }
  }

  private async create({ editor, name = '' }: NewChoice): Promise<void> {
    const folder = this.creating();
    if (!folder || this.busy) return;
    this.busy = true;
    try {
      const problem = await this.explorer.create(folder, editor, name);
      // Cancelled meanwhile.
      if (this.creating() !== folder) return;
      this.refusal.set(problem);
      if (problem !== null) return;
      this.close();
      this.chosen.emit();
    } finally {
      this.busy = false;
    }
  }

  protected async rename(file: FileEntry, name: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const problem = await this.explorer.rename(file, name);
      if (this.renaming() !== file) return;
      this.refusal.set(problem);
      if (problem === null) this.close();
    } finally {
      this.busy = false;
    }
  }

  /** Removes the dialog and gives the focus back to where it was opened from. */
  protected close(): void {
    this.creating.set(null);
    this.renaming.set(null);
    const origin = this.returnTo;
    this.returnTo = null;
    if (!origin) return;
    const key = origin.getAttribute('data-key');
    afterNextRender(
      () => {
        const items = this.element.nativeElement.querySelectorAll<HTMLElement>('[role=treeitem]');
        const again = [...items].find((item) => item.getAttribute('data-key') === key);
        (origin.isConnected ? origin : (again ?? items[0]))?.focus();
      },
      { injector: this.injector },
    );
  }

  private entryAt(target: Element): TreeEntry | undefined {
    const key = target.closest('[role=treeitem]')?.getAttribute('data-key');
    return key === null || key === undefined ? undefined : find(this.explorer.entries(), key);
  }

  private choose(event: Event): void {
    const key = (event.target as Element).closest('[role=treeitem]')?.getAttribute('data-key');
    const tree = this.tree();
    if (key === null || key === undefined || !tree) return;
    const entry = find(this.explorer.entries(), key);
    if (entry?.kind === 'folder') tree.toggle(key);
    else if (entry) {
      void this.explorer.open(entry);
      this.chosen.emit();
    }
    // The tree has selected what was chosen; the selected item is the document shown.
    tree.selection.set(this.explorer.activeKey());
  }
}

function toNodes(entries: readonly TreeEntry[]): HxTreeNode<TreeEntry>[] {
  return entries.map((entry) => ({
    key: entry.key,
    label: entry.name,
    data: entry,
    children: entry.kind === 'folder' ? toNodes(entry.entries) : undefined,
  }));
}

function find(entries: readonly TreeEntry[], key: string): TreeEntry | undefined {
  for (const entry of entries) {
    if (entry.key === key) return entry;
    const inside = entry.kind === 'folder' ? find(entry.entries, key) : undefined;
    if (inside) return inside;
  }
  return undefined;
}
