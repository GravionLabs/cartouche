import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { type DiagramEditorKind, type DiagramSample, EDITOR_KINDS } from '../documents/editor-kind';

/** What was chosen in the dialog. */
export interface NewChoice {
  readonly editor: DiagramEditorKind;
  /** Left out for an empty document. */
  readonly sample?: DiagramSample;
}

/**
 * The "New diagram" dialog: one card per registered kind, to start empty or from one of its
 * samples. It is open for as long as it exists.
 */
@Component({
  selector: 'cx-new-dialog',
  imports: [HxButton],
  template: `
    <dialog #dialog aria-labelledby="cx-new-title" (cancel)="cancel($event)">
      <h2 id="cx-new-title">New diagram</h2>
      <ul class="kinds">
        @for (editor of kinds; track editor.id) {
          <li [attr.data-kind]="editor.id">
            <h3>{{ editor.label }}</h3>
            @if (editor.description) {
              <p>{{ editor.description }}</p>
            }
            <button
              hx-button
              type="button"
              data-start="empty"
              [attr.aria-label]="'Empty ' + editor.label"
              (click)="chosen.emit({ editor })"
            >
              Empty
            </button>
            @if (editor.samples?.length) {
              <h4>Samples</h4>
              <ul class="samples">
                @for (sample of editor.samples; track sample.name) {
                  <li>
                    <button
                      type="button"
                      data-start="sample"
                      (click)="chosen.emit({ editor, sample })"
                    >
                      <strong>{{ sample.name }}</strong>
                      <span>{{ sample.description }}</span>
                    </button>
                  </li>
                }
              </ul>
            }
          </li>
        }
      </ul>
      <div class="actions">
        <button hx-button type="button" variant="text" severity="secondary" (click)="closed.emit()">
          Cancel
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      /* Room for the three kinds side by side; the list of them scrolls when the window is low. */
      width: min(52rem, 90vw);
      box-sizing: border-box;
      max-height: calc(100vh - 2rem);
      /* Opened from the top bar, the dialog is inside it and would take its small text. */
      font-size: 1rem;
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      text-align: left;
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
    }
    h2 {
      margin-top: 0;
      font-size: 1.1rem;
    }
    .kinds {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
      gap: var(--h-space-3);
      min-height: 0;
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-y: auto;
    }
    .kinds > li {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-2);
      padding: var(--h-space-3);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
    }
    h3 {
      margin: 0;
      font-size: 1rem;
    }
    h3::first-letter {
      text-transform: uppercase;
    }
    p {
      margin: 0;
      color: var(--h-text-muted-color);
    }
    h4 {
      margin: var(--h-space-2) 0 0;
      font-size: 0.9rem;
    }
    .samples {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .samples button {
      display: flex;
      flex-direction: column;
      width: 100%;
      padding: var(--h-space-2);
      font: inherit;
      color: inherit;
      text-align: left;
      background: transparent;
      border: 1px solid var(--cx-button-border-color);
      border-radius: var(--h-content-border-radius);
      cursor: pointer;
    }
    .samples button:hover {
      border-color: currentColor;
    }
    .samples span {
      color: var(--h-text-muted-color);
      font-size: 0.85rem;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      margin-top: var(--h-space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewDialog {
  readonly chosen = output<NewChoice>();
  readonly closed = output<void>();

  protected readonly kinds = inject(EDITOR_KINDS);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no `showModal`.
      if (dialog.showModal) dialog.showModal();
      else dialog.open = true;
    });
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }
}
