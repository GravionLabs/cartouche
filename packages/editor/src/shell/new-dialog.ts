import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  DestroyRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { HxButton, HxInput } from '@gravionlabs/helix-ui';
import {
  type DiagramEditorKind,
  type DiagramSample,
  EDITOR_KINDS,
  type SamplePicture,
} from '../documents/editor-kind';
import { DeviceStorage } from '../documents/device-storage';
import { Theme } from '../theme/theme';
import { lastKind } from './last-kind';
import { samplePictureSrc } from './sample-picture-src';

/** What was chosen in the dialog. */
export interface NewChoice {
  readonly editor: DiagramEditorKind;
  /** Left out for an empty document. */
  readonly sample?: DiagramSample;
  /** The name typed, when the dialog asks for one. */
  readonly name?: string;
}

/** Below this width the list of the kinds is a select field. */
export const NARROW_QUERY = '(width < 600px)';

/**
 * The "New diagram" dialog: the registered kinds on the left, and on the right the chosen one, to
 * start empty or from one of its samples. In a narrow window the kinds are a select field above.
 * It is open for as long as it exists. With `named` it is for a new file: it asks for a name too and
 * offers the empty diagram only.
 */
@Component({
  selector: 'cx-new-dialog',
  imports: [HxButton, HxInput],
  template: `
    <dialog
      #dialog
      aria-labelledby="cx-new-title"
      [class.narrow]="narrow()"
      (cancel)="cancel($event)"
    >
      <div class="body">
        <div class="side">
          <h2 id="cx-new-title">New diagram</h2>
          @if (narrow()) {
            <label class="select">
              Kind
              <select
                #chooser
                (change)="choose($any($event.target).value)"
                (keydown.enter)="createEmpty($event)"
              >
                @for (editor of kinds; track editor.id) {
                  <option [value]="editor.id" [selected]="editor === chosenKind()">
                    {{ title(editor) }}
                  </option>
                }
              </select>
            </label>
          } @else {
            <div
              class="kinds"
              role="tablist"
              aria-orientation="vertical"
              aria-label="Kind of diagram"
            >
              @for (editor of kinds; track editor.id) {
                <button
                  #tab
                  type="button"
                  role="tab"
                  [id]="'cx-new-tab-' + editor.id"
                  [attr.data-kind]="editor.id"
                  [attr.aria-selected]="editor === chosenKind()"
                  [attr.aria-controls]="editor === chosenKind() ? 'cx-new-panel' : null"
                  [attr.tabindex]="editor === chosenKind() ? 0 : -1"
                  (click)="choose(editor.id)"
                  (keydown)="move($event)"
                >
                  {{ title(editor) }}
                </button>
              }
            </div>
          }
        </div>
        @if (chosenKind(); as editor) {
          <div
            #panel
            class="panel"
            id="cx-new-panel"
            [attr.data-kind]="editor.id"
            [attr.role]="narrow() ? null : 'tabpanel'"
            [attr.aria-labelledby]="narrow() ? null : 'cx-new-tab-' + editor.id"
          >
            <h3>{{ title(editor) }}</h3>
            @if (named()) {
              <label class="select">
                Name
                <input
                  #nameField
                  hx-input
                  type="text"
                  data-new-name
                  autocomplete="off"
                  spellcheck="false"
                  [attr.aria-invalid]="refusal() ? true : null"
                  [attr.aria-describedby]="refusal() ? 'cx-new-refusal' : null"
                  (input)="typed.set(nameField.value)"
                  (keydown.enter)="createEmpty($event)"
                  [value]="typed()"
                />
              </label>
              @if (refusal(); as refusal) {
                <p id="cx-new-refusal" class="refusal" role="alert">{{ refusal }}</p>
              }
            }
            @if (editor.description) {
              <p>{{ editor.description }}</p>
            }
            <ul class="tiles">
              <li>
                <button
                  type="button"
                  data-start="empty"
                  [attr.aria-label]="'Empty ' + editor.label"
                  (click)="start(editor)"
                >
                  <span class="picture empty" aria-hidden="true">+</span>
                  <strong>Empty</strong>
                  <span class="description">A new {{ editor.label }} without content.</span>
                </button>
              </li>
              @for (sample of named() ? [] : editor.samples; track sample.name) {
                <li>
                  <button
                    type="button"
                    data-start="sample"
                    (click)="chosen.emit({ editor, sample })"
                  >
                    <span class="picture" aria-hidden="true">
                      @if (source(sample); as src) {
                        <img alt="" [src]="src" (error)="drop(sample)" />
                      }
                    </span>
                    <strong>{{ sample.name }}</strong>
                    <span class="description">{{ sample.description }}</span>
                  </button>
                </li>
              }
            </ul>
          </div>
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
      width: min(52rem, 90vw);
      /* All of the window but its distance to the edges, the same for every kind. */
      height: calc(100vh - 2rem);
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
    /* The title and the heading of the chosen kind start at the same height and are as high. */
    h2,
    h3 {
      margin: 0;
      line-height: 1.5rem;
    }
    h2 {
      font-size: 1.1rem;
    }
    .body {
      display: grid;
      grid-template-columns: 15rem minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      gap: var(--h-space-3);
      flex: 1;
      min-height: 0;
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-2);
      min-height: 0;
      /* As the panel has, so that the title is level with its heading. */
      padding-top: var(--h-space-1);
    }
    .kinds {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-1);
      min-height: 0;
      /* Room for the focus ring, which the scrolling would cut off; the list stays in line. */
      margin: 0 calc(-1 * var(--h-space-1));
      padding: var(--h-space-1);
      /* Only in a window too low for the list. */
      overflow-y: auto;
    }
    .kinds button {
      flex-shrink: 0;
      padding: var(--h-space-2);
      font: inherit;
      color: inherit;
      text-align: left;
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--h-content-border-radius);
      cursor: pointer;
    }
    .kinds button:hover {
      border-color: var(--cx-button-border-color);
    }
    .kinds button[aria-selected='true'] {
      font-weight: 600;
      border-color: currentColor;
    }
    /* In a low window the kinds stand closer, so that the list need not scroll. */
    @media (max-height: 34rem) {
      .kinds {
        gap: 0;
      }
      .kinds button {
        /* 24 px with the border, the least for a target, whatever the font: twelve kinds then fit a
           window 480 px high. */
        padding-block: 2px;
        line-height: 18px;
      }
    }
    .select {
      display: flex;
      align-items: center;
      gap: var(--h-space-2);
    }
    .select select {
      flex: 1;
      font: inherit;
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-2);
      min-height: 0;
      /* Room for the focus ring, which the scrolling would cut off. */
      padding: var(--h-space-1);
      overflow-y: auto;
    }
    .panel > * {
      flex-shrink: 0;
    }
    h3 {
      font-size: 1rem;
    }
    p {
      margin: 0;
      color: var(--h-text-muted-color);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(12rem, 100%), 1fr));
      gap: var(--h-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .tiles li {
      display: flex;
    }
    .tiles button {
      display: flex;
      flex-direction: column;
      gap: var(--h-space-1);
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
    .tiles button:hover {
      border-color: currentColor;
    }
    /* The ground of the drawings, so that one that does not fill the box has no edge. */
    .picture {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 8rem;
      overflow: hidden;
      background: #ffffff;
      border-radius: var(--h-content-border-radius);
    }
    :host-context(.app-dark) .picture {
      background: #1b1b1f;
    }
    :host-context(.app-high-contrast) .picture {
      background: #000000;
    }
    /* In a low window the drawings are shorter, so that the samples of a kind fit without scrolling. */
    @media (max-height: 50rem) {
      .picture {
        height: 6rem;
      }
    }
    .picture img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .picture.empty {
      font-size: 2rem;
      color: var(--h-text-muted-color);
    }
    .description {
      color: var(--h-text-muted-color);
      font-size: 0.85rem;
    }
    .select input {
      flex: 1;
      min-width: 0;
    }
    .refusal {
      color: var(--h-text-color);
      font-weight: 600;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      margin-top: var(--h-space-3);
    }
    /* The narrow form: the title above the select field, both above the chosen kind. */
    .narrow {
      height: min(36rem, calc(100vh - 2rem));
    }
    .narrow .body {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
    }
    .narrow .side {
      gap: 0;
      padding-top: 0;
    }
    .narrow h2 {
      margin-bottom: 0.83em;
      line-height: normal;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewDialog {
  readonly chosen = output<NewChoice>();
  readonly closed = output<void>();
  /** Set for a new file, whose name the dialog asks for. */
  readonly named = input(false);
  /** Why the name was refused; the dialog stays open for another one. */
  readonly refusal = input<string | null>(null);
  protected readonly typed = signal('');

  protected readonly kinds = inject(EDITOR_KINDS);
  private readonly storage = inject(DeviceStorage);
  /** The kind of the last new document, or the first one. */
  protected readonly chosenKind = signal(
    this.kinds.find(({ id }) => id === lastKind(this.storage)) ?? this.kinds[0],
  );
  protected readonly narrow = signal(false);

  private readonly theme = inject(Theme);
  /** Those loaded so far; a sample without one keeps an empty box. */
  private readonly pictures = signal<ReadonlyMap<DiagramSample, SamplePicture>>(new Map());

  private readonly injector = inject(Injector);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>('tab');
  private readonly chooser = viewChild<ElementRef<HTMLSelectElement>>('chooser');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    // Only the pictures of the chosen kind are loaded.
    effect(() => {
      if (this.named()) return;
      for (const sample of this.chosenKind()?.samples ?? []) void this.loadPicture(sample);
    });
    // jsdom has no `matchMedia`.
    const media = globalThis.matchMedia?.(NARROW_QUERY);
    if (media) {
      this.narrow.set(media.matches);
      const resized = () => {
        const active = document.activeElement;
        const onKinds = active?.matches('[role=tab], select') ?? false;
        this.narrow.set(media.matches);
        // The focused control is replaced by the other one.
        if (onKinds) afterNextRender(() => this.focusKind(), { injector: this.injector });
      };
      media.addEventListener('change', resized);
      inject(DestroyRef).onDestroy(() => media.removeEventListener('change', resized));
    }
    afterNextRender(() => {
      const dialog = this.dialog().nativeElement;
      // jsdom has no `showModal`.
      if (dialog.showModal) dialog.showModal();
      else dialog.open = true;
      this.focusKind();
    });
  }

  protected source(sample: DiagramSample): string | undefined {
    const picture = this.pictures().get(sample);
    return picture && samplePictureSrc(picture, this.theme.name());
  }

  /** A picture that cannot be shown is left out. */
  protected drop(sample: DiagramSample): void {
    this.pictures.update((pictures) => {
      const rest = new Map(pictures);
      rest.delete(sample);
      return rest;
    });
  }

  private async loadPicture(sample: DiagramSample): Promise<void> {
    try {
      const picture = await sample.picture?.();
      if (picture) this.pictures.update((pictures) => new Map(pictures).set(sample, picture));
    } catch {
      // The tile works without it.
    }
  }

  protected title({ label }: DiagramEditorKind): string {
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  protected choose(id: string): void {
    this.chosenKind.set(this.kinds.find((editor) => editor.id === id)!);
    const panel = this.panel()?.nativeElement;
    if (panel) panel.scrollTop = 0;
  }

  /** The keys of the list of kinds: the arrows choose another one, Enter starts it empty. */
  protected move(event: KeyboardEvent): void {
    if (event.key === 'Enter') return this.createEmpty(event);
    const at = this.kinds.indexOf(this.chosenKind()!);
    const count = this.kinds.length;
    const targets: Readonly<Record<string, number>> = {
      ArrowUp: (at + count - 1) % count,
      ArrowLeft: (at + count - 1) % count,
      ArrowDown: (at + 1) % count,
      ArrowRight: (at + 1) % count,
      Home: 0,
      End: count - 1,
    };
    const to = targets[event.key];
    if (to === undefined) return;
    event.preventDefault();
    this.choose(this.kinds[to]!.id);
    this.tabs()[to]!.nativeElement.focus();
  }

  protected createEmpty(event: Event): void {
    event.preventDefault();
    // A key held down since it opened the dialog creates nothing.
    if ((event as KeyboardEvent).repeat) return;
    this.start(this.chosenKind()!);
  }

  protected start(editor: DiagramEditorKind): void {
    this.chosen.emit(this.named() ? { editor, name: this.typed() } : { editor });
  }

  private focusKind(): void {
    const tab = this.tabs()[this.kinds.indexOf(this.chosenKind()!)];
    (tab ?? this.chooser())?.nativeElement.focus();
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }
}
