// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/draft-banner.ts and
// .html at commit 58d8016.

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DraftStore } from '../documents/draft-store';

/**
 * Offers to rescue or delete a draft that could not be opened, and says what could not be done with a
 * draft. It shows nothing when there is none of these. That drafts were reopened needs no answer; a
 * program says it itself, with `DraftStore.reopened`.
 */
@Component({
  selector: 'cx-draft-banner',
  host: { class: 'cx-compact' },
  imports: [HxButton],
  template: `
    @for (message of drafts.messages(); track $index) {
      <p class="failure" role="alert">{{ message }}</p>
    }
    @for (draft of drafts.failed(); track draft.id) {
      <div class="row">
        <p role="alert">
          {{ draft.name ? '"' + draft.name + '"' : 'A saved draft' }} could not be reopened:
          {{ draft.error }}
        </p>
        <span class="actions">
          @if (draft.retry) {
            <button hx-button type="button" data-draft="retry" (click)="drafts.retry(draft)">
              Try again
            </button>
          }
          @if (drafts.canDownload && draft.content !== undefined) {
            <button
              hx-button
              type="button"
              data-draft="download"
              [attr.aria-label]="'Download ' + (draft.name ?? 'the unreadable draft')"
              (click)="drafts.download(draft)"
            >
              Download
            </button>
          }
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            data-draft="delete"
            [attr.aria-label]="'Delete ' + (draft.name ?? 'the unreadable draft')"
            (click)="drafts.delete(draft)"
          >
            Delete
          </button>
        </span>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      max-height: 40vh;
      overflow-y: auto;
    }
    p {
      margin: 0;
    }
    .failure {
      padding: var(--h-space-2) var(--h-space-3);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--h-space-3);
      padding: var(--h-space-1) var(--h-space-3);
      background: var(--h-surface-panel);
      border-bottom: 1px solid var(--h-content-border-color);
    }
    .actions {
      display: flex;
      flex: none;
      gap: var(--h-space-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftBanner {
  protected readonly drafts = inject(DraftStore);
}
