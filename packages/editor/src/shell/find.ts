import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { CoversCanvas } from '../canvas/covers-canvas';
import type { OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { isMac } from '../shortcuts/shortcuts';
import { Icon } from './icon';

/** The least zoom at which a hit is shown, so that its texts can be read. */
const READABLE = 0.75;

/**
 * The search field over the canvas: it counts the elements of the document whose texts hold what was
 * typed, and goes from one to the next, selecting it and bringing it into view at a readable size.
 * The kind says which
 * elements and texts there are (`DiagramEditorModule.searchable`). Closed until {@link open}.
 */
@Component({
  selector: 'cx-find',
  imports: [CoversCanvas, HxButton, Icon],
  template: `
    @if (shown()) {
      <div
        class="find"
        role="search"
        aria-label="Find an element"
        [cxCoversCanvas]="controls()"
        [cxFit]="false"
        (keydown)="onKey($event)"
      >
        <input
          #field
          type="search"
          aria-label="Find an element"
          placeholder="Find by name"
          autocomplete="off"
          spellcheck="false"
          [value]="query()"
          (input)="type(field.value)"
        />
        <span class="count" role="status">{{ count() }}</span>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          data-find="previous"
          aria-label="Previous hit"
          title="Previous hit (Shift+Enter)"
          [attr.aria-disabled]="hits().length ? null : true"
          (click)="go(-1)"
        >
          <cx-icon name="directionUp" />
        </button>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          data-find="next"
          aria-label="Next hit"
          title="Next hit (Enter)"
          [attr.aria-disabled]="hits().length ? null : true"
          (click)="go(1)"
        >
          <cx-icon name="directionDown" />
        </button>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          iconOnly
          data-find="close"
          aria-label="Close search"
          title="Close search (Esc)"
          (click)="close()"
        >
          <cx-icon name="close" />
        </button>
      </div>
    }
  `,
  styles: `
    .find {
      position: absolute;
      top: var(--h-space-4);
      left: 50%;
      z-index: 3;
      display: flex;
      align-items: center;
      gap: 2px;
      box-sizing: border-box;
      width: max-content;
      max-width: calc(100% - 2 * var(--h-space-4));
      padding: 4px;
      background: var(--h-surface-card);
      border: 1px solid var(--cx-float-border-color);
      border-radius: var(--cx-float-radius);
      box-shadow: var(--cx-float-shadow);
      transform: translateX(-50%);
    }
    input {
      width: 14rem;
      min-width: 0;
      min-height: 24px;
      padding: 4px 8px;
      font: inherit;
      color: var(--h-text-color);
      background: var(--h-form-field-background);
      border: 1px solid var(--h-form-field-border-color);
      border-radius: var(--h-content-border-radius);
    }
    .count {
      min-width: 6rem;
      padding: 0 4px;
      color: var(--h-text-muted-color);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Find {
  readonly document = input.required<OpenDocument>();

  private readonly page = inject(DOCUMENT);
  private readonly mac = isMac(this.page.defaultView);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  /** What had the focus before the field, to get it back. */
  private opener: HTMLElement | null = null;

  protected readonly shown = signal(false);
  protected readonly query = signal('');
  /** The id of the hit that was gone to last. */
  private readonly current = signal<string | undefined>(undefined);

  protected readonly controls = computed(() => this.document().injector.get(CanvasControls));

  /** The texts in lower case, made once per model and not for every key. */
  private readonly elements = computed(() => {
    if (!this.shown()) return [];
    return (this.document().searchable?.() ?? []).map(({ id, texts }) => ({
      id,
      texts: texts.map((text) => text.toLowerCase()),
    }));
  });

  /** The ids of the elements found. */
  protected readonly hits = computed(() => {
    const wanted = this.query().toLowerCase();
    if (!wanted) return [];
    return this.elements()
      .filter(({ texts }) => texts.some((text) => text.includes(wanted)))
      .map(({ id }) => id);
  });

  protected readonly count = computed(() => {
    if (!this.query()) return '';
    const hits = this.hits();
    if (hits.length === 0) return 'No hits';
    const at = hits.indexOf(this.current() ?? '');
    const all = `${hits.length} ${hits.length === 1 ? 'hit' : 'hits'}`;
    return at < 0 ? all : `${at + 1} of ${all}`;
  });

  constructor() {
    effect(() => {
      const field = this.field()?.nativeElement;
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  /** Shows the field with the focus; what was searched last is selected, to type over it. */
  open(): void {
    const field = this.field()?.nativeElement;
    if (field) {
      field.focus({ preventScroll: true });
      field.select();
      return;
    }
    const focused = this.page.activeElement;
    this.opener = focused instanceof HTMLElement ? focused : null;
    this.current.set(undefined);
    this.shown.set(true);
  }

  protected close(): void {
    this.shown.set(false);
    // Not back to an element of the canvas: the focus selects a group and brings it into view.
    const back = this.opener?.closest<HTMLElement>('f-flow') ?? this.opener;
    if (back?.isConnected) back.focus({ preventScroll: true });
    else this.field()?.nativeElement.blur();
  }

  protected type(query: string): void {
    this.query.set(query);
    this.current.set(undefined);
  }

  /** To the next hit, or the previous one with -1, around the ends. */
  protected go(step: 1 | -1): void {
    const hits = this.hits();
    if (hits.length === 0) return;
    const at = hits.indexOf(this.current() ?? '');
    const next =
      at < 0 ? (step > 0 ? 0 : hits.length - 1) : (at + step + hits.length) % hits.length;
    const id = hits[next]!;
    this.current.set(id);
    this.document().injector.get(Selection).set([id]);
    // Also for a hit that is selected already but has been moved out of view.
    this.controls().canvas()?.revealElement(id, READABLE);
  }

  protected onKey(event: KeyboardEvent): void {
    const mod = this.mac ? event.metaKey : event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'f') {
      this.open();
    } else if (event.key === 'Escape') {
      this.close();
    } else if (event.key === 'Enter' && event.target === this.field()?.nativeElement) {
      this.go(event.shiftKey ? -1 : 1);
    } else {
      return;
    }
    // Neither the browser's own search nor the canvas, which would clear the selection.
    event.preventDefault();
    event.stopPropagation();
  }
}
