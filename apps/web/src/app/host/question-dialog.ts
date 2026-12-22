import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { BrowserHost } from './browser-host';

/** Shows the question of the {@link BrowserHost} as a modal dialog. Escape cancels it. */
@Component({
  selector: 'app-question-dialog',
  imports: [HxButton],
  template: `
    <dialog #dialog aria-labelledby="question-title" (cancel)="cancel($event)">
      @if (host.asked(); as question) {
        <h2 id="question-title">{{ question.title }}</h2>
        <p>{{ question.message }}</p>
        <div class="answers">
          @for (answer of question.answers; track answer.id) {
            <button hx-button type="button" variant="outlined" (click)="host.answer(answer.id)">
              {{ answer.label }}
            </button>
          }
        </div>
      }
    </dialog>
  `,
  styles: `
    dialog {
      max-width: 28rem;
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
    }
    h2 {
      margin-top: 0;
      font-size: 1.1rem;
    }
    .answers {
      display: flex;
      justify-content: flex-end;
      gap: var(--h-space-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionDialog {
  protected readonly host = inject(BrowserHost);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      const asked = this.host.asked() !== null;
      if (asked === dialog.open) return;
      // jsdom has no `showModal`.
      if (asked) {
        if (dialog.showModal) dialog.showModal();
        else dialog.open = true;
      } else if (dialog.close) dialog.close();
      else dialog.open = false;
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.host.answer(null);
  }
}
