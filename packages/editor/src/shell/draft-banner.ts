// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/web/src/app/draft-banner.ts and
// .html at commit 58d8016.

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DraftStore } from '../documents/draft-store';

/**
 * Offers the unsaved changes of an earlier session back, and says what could not be done with a
 * draft. It shows nothing when there is neither.
 */
@Component({
  selector: 'cx-draft-banner',
  host: { class: 'cx-compact' },
  imports: [DatePipe, HxButton],
  template: `
    @for (message of drafts.messages(); track $index) {
      <p class="failure" role="alert">{{ message }}</p>
    }
    @if (drafts.found().length > 0) {
      <section role="status" aria-label="Unsaved changes from an earlier session">
        <ul>
          @for (draft of drafts.found(); track draft.id) {
            <li>
              <span>
                @if ('error' in draft) {
                  A saved draft could not be read: {{ draft.error }}
                } @else {
                  Unsaved changes to <strong>{{ draft.name }}</strong> from
                  {{ draft.savedAt | date: 'medium' }} were found.
                }
              </span>
              <span class="actions">
                @if (!('error' in draft)) {
                  <button
                    hx-button
                    type="button"
                    data-draft="restore"
                    [attr.aria-label]="'Restore ' + draft.name"
                    (click)="drafts.restore(draft)"
                  >
                    Restore
                  </button>
                }
                <button
                  hx-button
                  type="button"
                  variant="text"
                  severity="secondary"
                  data-draft="discard"
                  [attr.aria-label]="
                    'Discard ' + ('error' in draft ? 'the unreadable draft' : draft.name)
                  "
                  (click)="drafts.discard(draft)"
                >
                  Discard
                </button>
              </span>
            </li>
          }
        </ul>
        @if (drafts.found().length > 1) {
          <div class="actions all">
            <button hx-button type="button" data-draft="restore-all" (click)="drafts.restoreAll()">
              Restore all
            </button>
            <button
              hx-button
              type="button"
              variant="text"
              severity="secondary"
              data-draft="discard-all"
              (click)="drafts.discardAll()"
            >
              Discard all
            </button>
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
    }
    .failure {
      margin: 0;
      padding: var(--h-space-2) var(--h-space-3);
    }
    section {
      max-height: 40vh;
      overflow-y: auto;
      padding: var(--h-space-2) var(--h-space-3);
      background: var(--h-surface-panel);
      border-bottom: 1px solid var(--h-content-border-color);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--h-space-3);
      padding-block: var(--h-space-1);
    }
    .actions {
      display: flex;
      flex: none;
      gap: var(--h-space-1);
    }
    .all {
      justify-content: flex-end;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftBanner {
  protected readonly drafts = inject(DraftStore);
}
