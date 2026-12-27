import { booleanAttribute, ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { Icon } from './icon';

/**
 * The notice and the error about the document shown, as pills for the header of a program. A program
 * that shows the notices itself leaves them out with `errorsOnly`.
 */
@Component({
  selector: 'cx-document-messages',
  host: { class: 'cx-compact' },
  imports: [HxButton, Icon],
  template: `
    @if (active()?.store; as store) {
      @if (!errorsOnly() && store.notice(); as notice) {
        <p class="pill notice" role="status">
          <span [title]="notice">{{ notice }}</span>
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            iconOnly
            aria-label="Close notice"
            (click)="store.setNotice(null)"
          >
            <cx-icon name="close" />
          </button>
        </p>
      }
      @if (store.error(); as error) {
        <p class="pill error" role="alert">
          <span [title]="error">{{ error }}</span>
          <button
            hx-button
            type="button"
            variant="text"
            severity="secondary"
            iconOnly
            aria-label="Close error"
            (click)="store.setError(null)"
          >
            <cx-icon name="close" />
          </button>
        </p>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--h-space-2);
      min-width: 0;
    }
    :host:empty {
      display: none;
    }
    .pill {
      display: flex;
      align-items: center;
      gap: var(--h-space-1);
      /* Room for the close button and a bit of the text. */
      min-width: 2.75rem;
      max-width: 26rem;
      margin: 0;
      padding-inline-start: var(--h-space-3);
      color: var(--h-text-color);
      border: 1px solid;
      border-radius: 999px;
    }
    .notice {
      background: color-mix(in srgb, var(--h-amber-500) 12%, var(--h-surface-card));
      border-color: color-mix(in srgb, var(--h-amber-500) 50%, var(--h-content-border-color));
    }
    .error {
      background: color-mix(in srgb, var(--h-red-500) 10%, var(--h-surface-card));
      border-color: color-mix(in srgb, var(--h-red-500) 50%, var(--h-content-border-color));
    }
    button {
      flex: none;
    }
    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentMessages {
  readonly errorsOnly = input(false, { transform: booleanAttribute });
  protected readonly active = inject(DocumentRegistry).active;
}
