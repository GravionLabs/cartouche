// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/error-banner.ts and error-banner.html at commit
// 58d8016414153d1d95d87b334252690f5e75b6d6.

import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { HOST } from '../host/host-token';
import { AppErrors } from './app-errors';
import { suggestedName } from './document-files';
import { Icon } from './icon';

/**
 * Shown after an unexpected error ({@link AppErrors}). It never changes the document; it offers to
 * copy the diagram shown or to save a copy of it, so that nothing is lost even if the program has to
 * be started again. A program puts it first in its root, above what may fail.
 */
@Component({
  selector: 'cx-error-banner',
  host: { class: 'cx-compact' },
  imports: [HxButton, Icon],
  template: `
    @if (errors.current(); as error) {
      <div class="banner">
        <div class="text" role="alert">
          <strong>Something went wrong.</strong>
          <span class="detail" [title]="error.message">{{ error.message }}</span>
        </div>
        @if (active()) {
          <button hx-button type="button" data-rescue="copy" (click)="copy()">Copy diagram</button>
          @if (canSave) {
            <button
              hx-button
              type="button"
              variant="outlined"
              severity="secondary"
              data-rescue="download"
              (click)="download()"
            >
              Download a copy
            </button>
          }
        }
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          aria-label="Close"
          data-rescue="close"
          (click)="errors.dismiss()"
        >
          <cx-icon name="close" />
        </button>
        <p class="feedback" role="status">{{ feedback() }}</p>
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset-inline: var(--h-space-4);
      bottom: var(--h-space-4);
      z-index: 1000;
      display: flex;
      justify-content: center;
      pointer-events: none;
    }
    .banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--h-space-2);
      max-width: 45rem;
      padding: var(--h-space-2) var(--h-space-3);
      color: var(--h-text-color);
      background: color-mix(in srgb, var(--h-red-500) 10%, var(--h-surface-card));
      border: 1px solid color-mix(in srgb, var(--h-red-500) 50%, var(--h-content-border-color));
      border-radius: calc(2 * var(--h-content-border-radius));
      box-shadow: var(--h-overlay-popover-shadow);
      pointer-events: auto;
    }
    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 12rem;
    }
    .detail {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .feedback {
      flex-basis: 100%;
      margin: 0;
    }
    .feedback:empty {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorBanner {
  protected readonly errors = inject(AppErrors);
  /** Also behind the settings: the diagram of an error can still be rescued. */
  protected readonly active = inject(DocumentRegistry).current;
  private readonly host = inject(HOST);
  protected readonly canSave = this.host.abilities.has('files');

  /** What the last action did; another error or document starts afresh. */
  protected readonly feedback = linkedSignal({
    source: () => [this.errors.current(), this.active()],
    computation: () => '',
  });

  protected async copy(): Promise<void> {
    await this.rescue('The diagram could not be copied', async (_, text) => {
      await this.host.copy({ text });
      this.feedback.set('The diagram is on the clipboard.');
    });
  }

  protected async download(): Promise<void> {
    await this.rescue('A copy could not be saved', async (document, text) => {
      const saved = await this.host.saveAs(suggestedName(document), text);
      if (saved) this.feedback.set(`A copy was saved as ${saved.name}.`);
    });
  }

  private async rescue(
    failure: string,
    action: (document: OpenDocument, text: string) => Promise<void>,
  ): Promise<void> {
    const document = this.active();
    if (!document) return;
    this.feedback.set('');
    try {
      const text = document.store.recoveryText();
      if (text === null) throw new Error('it cannot be written as text');
      await action(document, text);
    } catch (error) {
      console.error(error);
      this.feedback.set(`${failure}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
