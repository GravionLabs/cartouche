import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { FileWatch } from '../documents/file-watch';

/**
 * Says that others have changed or deleted the file of an open document. It offers the answers for
 * the document shown, and to show each other one. It takes its own room above the editor.
 */
@Component({
  selector: 'cx-file-change-banner',
  imports: [HxButton],
  template: `
    @for (message of messages(); track message.document.id) {
      <div class="message" [attr.data-file-change]="message.change">
        <p role="alert">
          @if (message.change === 'deleted') {
            "{{ message.document.store.name() }}" was deleted. The document stays open and is not
            saved.
          } @else if (message.document.store.dirty()) {
            "{{ message.document.store.name() }}" has changed outside the editor, and it has unsaved
            changes here.
          } @else {
            "{{ message.document.store.name() }}" has changed outside the editor.
          }
        </p>
        @if (message.document !== registry.active()) {
          <button
            hx-button
            type="button"
            variant="text"
            data-answer="show"
            [attr.aria-label]="'Show ' + message.document.store.name()"
            (click)="registry.activate(message.document.id)"
          >
            Show
          </button>
        } @else if (message.change === 'deleted') {
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            data-answer="dismiss"
            (click)="watch.keep(message.document.id)"
          >
            Dismiss
          </button>
        } @else {
          <button
            hx-button
            type="button"
            data-answer="reload"
            [disabled]="message.document.store.locked()"
            (click)="watch.reload(message.document)"
          >
            {{ message.document.store.dirty() ? 'Reload and lose my changes' : 'Reload' }}
          </button>
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            data-answer="keep"
            (click)="watch.keep(message.document.id)"
          >
            {{ message.document.store.dirty() ? 'Keep my changes' : 'Keep as it is' }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      max-height: 30vh;
      overflow-y: auto;
    }
    .message {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--h-space-2);
      padding: var(--h-space-2) var(--h-space-4);
      border-bottom: 1px solid var(--h-content-border-color);
    }
    p {
      flex: 1;
      min-width: 12rem;
      margin: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileChangeBanner {
  protected readonly registry = inject(DocumentRegistry);
  protected readonly watch = inject(FileWatch);

  /** The document shown first. */
  protected readonly messages = computed(() => {
    const changes = this.watch.changes();
    const active = this.registry.activeId();
    return this.registry
      .documents()
      .flatMap((document) => {
        const change = changes.get(document.id);
        return change ? [{ document, change }] : [];
      })
      .sort((a, b) => Number(b.document.id === active) - Number(a.document.id === active));
  });
}
