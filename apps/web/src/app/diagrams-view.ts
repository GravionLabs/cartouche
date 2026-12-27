import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { DocumentFiles, DocumentRegistry, HOST, RecentFiles } from '@gravionlabs/cartouche-editor';
import type { RecentFile } from '@gravionlabs/cartouche-editor';
import { HxButton } from '@gravionlabs/helix-ui';

/**
 * The view "Diagrams" of the sidebar: the open documents, and the recent files of a host that has
 * them.
 */
@Component({
  selector: 'app-diagrams-view',
  imports: [HxButton],
  template: `
    <h2>Diagrams</h2>
    <section aria-labelledby="app-open-diagrams">
      <h3 id="app-open-diagrams">Open</h3>
      @if (documents().length > 0) {
        <ul>
          @for (document of documents(); track document.id) {
            <li>
              <button
                hx-button
                type="button"
                variant="text"
                severity="secondary"
                data-open-document
                [attr.title]="document.name"
                [attr.aria-current]="document.active ? 'true' : null"
                (click)="activate(document.id)"
              >
                <span class="name">{{ document.name }}</span>
                @if (document.dirty) {
                  <span class="dot" aria-hidden="true"></span>
                  <span class="hidden-text">(unsaved changes)</span>
                }
              </button>
            </li>
          }
        </ul>
      } @else {
        <p>No open diagrams. New and Open are in the top bar.</p>
      }
    </section>
    @if (hasRecent) {
      <section aria-labelledby="app-recent-files">
        <h3 id="app-recent-files">Recent</h3>
        @if (recent.files().length > 0) {
          <ul>
            @for (file of recent.files(); track file.id) {
              <li>
                <button
                  hx-button
                  type="button"
                  variant="text"
                  severity="secondary"
                  data-recent-file
                  [attr.title]="file.name"
                  (click)="openRecent(file)"
                >
                  <span class="name">{{ file.name }}</span>
                </button>
              </li>
            }
          </ul>
        } @else {
          <p>No recent files.</p>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      padding: var(--h-space-2);
      font-size: var(--h-font-size-sm);
    }
    h2,
    h3 {
      margin: 0;
      padding: var(--h-space-1) var(--h-space-2);
      font-size: var(--h-font-size-sm);
    }
    h3 {
      color: var(--h-text-muted-color);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    p {
      margin: 0;
      padding: var(--h-space-1) var(--h-space-2);
      color: var(--h-text-muted-color);
    }
    button {
      display: flex;
      justify-content: flex-start;
      gap: var(--h-space-2);
      width: 100%;
      min-width: 0;
    }
    button[aria-current] {
      background: var(--h-highlight-background);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      margin-inline-start: auto;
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
export class DiagramsView {
  private readonly registry = inject(DocumentRegistry);
  private readonly files = inject(DocumentFiles);
  protected readonly recent = inject(RecentFiles);
  protected readonly hasRecent = inject(HOST).abilities.has('recent-files');

  /** A document or a file was chosen. */
  readonly chosen = output();

  protected readonly documents = computed(() =>
    this.registry.documents().map(({ id, store }) => ({
      id,
      name: store.name(),
      dirty: store.dirty(),
      active: id === this.registry.active()?.id,
    })),
  );

  protected activate(id: string): void {
    this.registry.activate(id);
    this.chosen.emit();
  }

  protected openRecent(file: RecentFile): void {
    void this.files.openRecent(file);
    this.chosen.emit();
  }
}
