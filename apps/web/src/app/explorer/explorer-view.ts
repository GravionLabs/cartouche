import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { HxButton, HxTree, type HxTreeNode, HxTreeNodeTemplate } from '@gravionlabs/helix-ui';
import { Explorer } from './explorer';
import { places, type TreeEntry } from './explorer-tree';

/**
 * The view "Explorer" of the sidebar: the tree of the diagrams of a folder, with marks for open
 * files with unsaved changes and for those changed or deleted outside. The document shown is the
 * selected item. A click, Enter or the space bar opens a file, and opens or closes a folder.
 */
@Component({
  selector: 'app-explorer-view',
  imports: [HxButton, HxTree, HxTreeNodeTemplate],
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
      @if (explorer.folder()) {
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
    if (event.key === 'Enter' || event.key === ' ') this.choose(event);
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
