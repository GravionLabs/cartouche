import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { type DiagramEditorKind, type DiagramSample, EDITOR_KINDS } from '../documents/editor-kind';
import { readLastKind, rememberLastKind } from './last-kind';

/** What was chosen in the dialog. */
export interface NewChoice {
  readonly editor: DiagramEditorKind;
  /** Left out for an empty document. */
  readonly sample?: DiagramSample;
}

/**
 * The "New diagram" dialog: the registered kinds on the left, and on the right the empty document and
 * the samples of the chosen one. It is open for as long as it exists.
 */
@Component({
  selector: 'cx-new-dialog',
  imports: [HxButton],
  template: `
    <dialog #dialog aria-labelledby="cx-new-title" (cancel)="cancel($event)">
      <h2 id="cx-new-title">New diagram</h2>
      <div class="panes">
        <!-- The same choice twice; the style sheet shows the one that fits the window. -->
        <select #select aria-label="Kind of diagram" (change)="show(kinds[select.selectedIndex]!)">
          @for (editor of kinds; track editor.id) {
            <option [selected]="editor === shown()">{{ capitalized(editor.label) }}</option>
          }
        </select>
        <div class="kinds" role="radiogroup" aria-label="Kind of diagram">
          @for (editor of kinds; track editor.id) {
            <label [attr.data-kind]="editor.id">
              <input
                type="radio"
                name="cx-new-kind"
                [checked]="editor === shown()"
                (change)="show(editor)"
              />
              <span>{{ editor.label }}</span>
            </label>
          }
        </div>
        @if (shown(); as editor) {
          <section #starts class="starts" aria-labelledby="cx-new-kind-title">
            <h3 id="cx-new-kind-title">{{ editor.label }}</h3>
            @if (editor.description) {
              <p>{{ editor.description }}</p>
            }
            <button hx-button type="button" data-start="empty" (click)="choose({ editor })">
              Empty {{ editor.label }}
            </button>
            @if (editor.samples?.length) {
              <h4>Samples</h4>
              <ul class="samples">
                @for (sample of editor.samples; track sample.id) {
                  <li>
                    <button type="button" data-start="sample" (click)="choose({ editor, sample })">
                      <strong>{{ sample.name }}</strong>
                      <span>{{ sample.description }}</span>
                    </button>
                  </li>
                }
              </ul>
            }
          </section>
        }
      </div>
      <div class="actions">
        <button hx-button type="button" variant="text" severity="secondary" (click)="closed.emit()">
          Cancel
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      /* A fixed size: it does not jump when another kind has more samples. */
      width: min(52rem, 90vw);
      height: min(38rem, 100vh - 2rem);
      box-sizing: border-box;
      max-height: none;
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
    .panes {
      display: flex;
      flex: 1;
      gap: var(--h-space-3);
      min-height: 0;
    }
    select {
      display: none;
      flex: none;
      padding: var(--h-space-2);
      font: inherit;
      color: inherit;
      background: var(--h-surface-card);
      border: 1px solid var(--cx-button-border-color);
      border-radius: var(--h-content-border-radius);
    }
    .kinds {
      display: flex;
      flex: 0 0 15rem;
      flex-direction: column;
      gap: var(--h-space-1);
      box-sizing: border-box;
      padding-right: var(--h-space-3);
      border-right: 1px solid var(--h-content-border-color);
      overflow-y: auto;
    }
    label {
      position: relative;
      display: flex;
      flex: none;
      align-items: center;
      padding: var(--h-space-2) var(--h-space-3);
      border-radius: var(--h-content-border-radius);
      cursor: pointer;
    }
    label:hover {
      background: var(--h-highlight-background);
    }
    label:has(:checked) {
      font-weight: 600;
      background: var(--h-highlight-background);
      box-shadow: inset 3px 0 var(--h-primary-color);
    }
    label:has(:focus-visible) {
      outline: 2px solid var(--h-focus-ring-color);
      outline-offset: -2px;
    }
    /* The whole row is the radio button. */
    input {
      position: absolute;
      inset: 0;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }
    label span {
      display: block;
    }
    label span::first-letter,
    h3::first-letter {
      text-transform: uppercase;
    }
    .starts {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--h-space-2);
      min-width: 0;
      /* Room for the focus ring, which the scrolling would cut off. */
      padding: 3px;
      overflow-y: auto;
    }
    .starts > * {
      flex: none;
    }
    h3 {
      margin: 0;
      font-size: 1rem;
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
      width: 100%;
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
    @media (max-width: 40rem) {
      .panes {
        flex-direction: column;
      }
      select {
        display: block;
      }
      .kinds {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewDialog {
  readonly chosen = output<NewChoice>();
  readonly closed = output<void>();

  protected readonly kinds = inject(EDITOR_KINDS);
  /** The kind whose samples are shown: at first the one a document was last made of. */
  protected readonly shown = signal(lastOf(this.kinds));
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly starts = viewChild<ElementRef<HTMLElement>>('starts');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no `showModal`.
      if (dialog.showModal) dialog.showModal();
      else dialog.open = true;
      // The browser takes the first control. In a narrow window that is the select field, and the
      // radio buttons are hidden and do not take the focus from it.
      dialog.querySelector<HTMLInputElement>('input:checked')?.focus();
    });
  }

  /** For an option, which a style sheet cannot capitalize. */
  protected capitalized(label: string): string {
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  protected show(editor: DiagramEditorKind): void {
    this.shown.set(editor);
    const starts = this.starts()?.nativeElement;
    if (starts) starts.scrollTop = 0;
  }

  protected choose(choice: NewChoice): void {
    rememberLastKind(choice.editor.id);
    this.chosen.emit(choice);
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }
}

function lastOf(kinds: readonly DiagramEditorKind[]): DiagramEditorKind | undefined {
  const last = readLastKind();
  return kinds.find(({ id }) => id === last) ?? kinds[0];
}
