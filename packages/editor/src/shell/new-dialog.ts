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
import { type DiagramEditorKind, EDITOR_KINDS } from '../documents/editor-kind';

/** What was chosen in the dialog. */
export interface NewChoice {
  readonly editor: DiagramEditorKind;
  readonly sample: boolean;
}

/**
 * The "New diagram" dialog: one card per registered kind, to start empty or from its sample. It is
 * open for as long as it exists.
 */
@Component({
  selector: 'cx-new-dialog',
  imports: [HxButton],
  template: `
    <dialog #dialog aria-labelledby="cx-new-title" (cancel)="cancel($event)">
      <h2 id="cx-new-title">New diagram</h2>
      <ul>
        @for (editor of kinds; track editor.kind.id) {
          <li [attr.data-kind]="editor.kind.id">
            <h3>{{ editor.kind.label }}</h3>
            @if (editor.description) {
              <p>{{ editor.description }}</p>
            }
            <div class="starts">
              <button
                hx-button
                type="button"
                data-start="empty"
                [attr.aria-label]="'Empty ' + editor.kind.label"
                (click)="chosen.emit({ editor, sample: false })"
              >
                Empty
              </button>
              @if (editor.sample) {
                <button
                  hx-button
                  type="button"
                  variant="outlined"
                  data-start="sample"
                  [attr.aria-label]="'Sample ' + editor.kind.label"
                  (click)="chosen.emit({ editor, sample: true })"
                >
                  Sample
                </button>
              }
            </div>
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
      width: min(36rem, 90vw);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-content-border-radius);
      text-align: left;
    }
    h2 {
      margin-top: 0;
      font-size: 1.1rem;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
      gap: var(--h-space-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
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
    .starts {
      display: flex;
      gap: var(--h-space-2);
      margin-top: auto;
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
