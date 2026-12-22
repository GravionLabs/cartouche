import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { CanvasControls } from '../canvas/canvas-controls';
import type { DetailsContribution } from '../documents/editor-kind';
import { commitOnFileKey, commitOnPressElsewhere } from '../inspector/commit-fields';
import { Icon } from './icon';

// Material Icons (Apache 2.0): "expand_more" and "expand_less".
const EXPAND = 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z';
const COLLAPSE = 'm12 8-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z';

/**
 * A card at the top left of the canvas with the name of the diagram, after Ariadne's; unfolded it
 * shows the description. A field commits on `change` (leaving it, or Enter in the name), so every
 * edit is one undo step. Escape folds the card. Fit keeps the diagram clear of it, and what a canvas
 * shows at the top left goes beside it (`--cx-top-left-wide`, its right edge) or below it
 * (`--cx-top-left-taken`, its bottom edge), both set on the parent of the card.
 */
@Component({
  selector: 'cx-diagram-details',
  imports: [Icon],
  template: `
    <div class="head">
      <input
        #name
        type="text"
        class="name"
        aria-label="Diagram name"
        [value]="details().name()"
        (change)="setName(name)"
      />
      <button
        #toggle
        type="button"
        class="toggle"
        aria-controls="cx-diagram-description"
        [class.filled]="!!details().description()"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="open() ? 'Hide the description' : 'Show the description'"
        [title]="open() ? 'Hide the description' : 'Show the description'"
        (click)="open.set(!open())"
      >
        <cx-icon [path]="open() ? collapseIcon : expandIcon" />
      </button>
    </div>
    @if (open()) {
      <textarea
        #description
        id="cx-diagram-description"
        rows="4"
        aria-label="Diagram description"
        placeholder="What the diagram shows"
        [value]="details().description()"
        (change)="setDescription(description)"
      ></textarea>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--h-space-1);
      padding: var(--h-space-1);
      color: var(--h-text-color);
      background: var(--h-surface-card);
      border: 1px solid var(--h-content-border-color);
      border-radius: var(--h-border-radius-xl);
      box-shadow: var(--h-overlay-popover-shadow);
      font-size: var(--h-font-size-sm);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--h-space-1);
    }
    input,
    textarea {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      padding: var(--h-space-1) var(--h-space-2);
      color: inherit;
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--h-border-radius-md);
      font: inherit;
    }
    .name {
      font-size: var(--h-font-size-md);
      font-weight: 600;
      text-overflow: ellipsis;
    }
    textarea {
      border-color: var(--h-form-field-border-color);
      background: var(--h-form-field-background);
      resize: vertical;
      max-height: 40vh;
    }
    input:hover,
    textarea:hover {
      border-color: var(--h-primary-hover-color);
    }
    input:focus,
    textarea:focus {
      outline: none;
      border-color: var(--h-focus-ring-color);
      box-shadow: 0 0 0 3px var(--cx-focus-halo-color, var(--h-highlight-background));
    }
    .toggle {
      display: grid;
      flex: none;
      width: 30px;
      height: 30px;
      padding: 0;
      place-items: center;
      color: var(--h-text-muted-color);
      background: transparent;
      border: 0;
      border-radius: var(--h-border-radius-md);
      cursor: pointer;
    }
    .toggle.filled {
      color: var(--h-primary-color);
    }
    .toggle:hover {
      background: var(--h-surface-hover);
    }
    .toggle:focus-visible {
      outline: 2px solid var(--h-focus-ring-color);
      outline-offset: 1px;
    }
  `,
  host: { role: 'group', 'aria-label': 'Diagram', '(keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiagramDetails {
  readonly details = input.required<DetailsContribution>();
  /** Those of the document: the card tells its canvas what it hides. */
  readonly controls = input.required<CanvasControls>();

  protected readonly open = signal(false);
  protected readonly expandIcon = EXPAND;
  protected readonly collapseIcon = COLLAPSE;

  private readonly destroyRef = inject(DestroyRef);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    this.destroyRef.onDestroy(commitOnPressElsewhere(inject(DOCUMENT), element));
    effect((onCleanup) => {
      const controls = this.controls();
      controls.cover(element);
      onCleanup(() => controls.uncover(element));
    });
    afterNextRender(() => this.takeRoom(element));
  }

  /** Follows the height of the card, which changes as it folds and as the description is resized. */
  private takeRoom(element: HTMLElement): void {
    const parent = element.parentElement;
    // jsdom has none.
    if (!parent || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const bottom = element.offsetTop + element.offsetHeight;
      parent.style.setProperty('--cx-top-left-taken', `${bottom}px`);
      const right = element.offsetLeft + element.offsetWidth;
      parent.style.setProperty('--cx-top-left-wide', `${right}px`);
    });
    observer.observe(element);
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      parent.style.removeProperty('--cx-top-left-taken');
      parent.style.removeProperty('--cx-top-left-wide');
    });
  }

  protected setName(field: HTMLInputElement): void {
    this.details().setName(field.value);
    // A refused or trimmed name leaves the model as it was, so the binding would not change.
    field.value = this.details().name();
  }

  protected setDescription(field: HTMLTextAreaElement): void {
    this.details().setDescription(field.value);
    field.value = this.details().description();
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      // Leaving the field commits it, before it is gone.
      this.toggle().nativeElement.focus();
      this.open.set(false);
      return;
    }
    commitOnFileKey(event);
  }
}
