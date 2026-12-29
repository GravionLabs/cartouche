import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  isRef,
  messageNumbers,
  numberedText,
  type SequenceDiagram,
  type WalkContext,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { mayRun, shortcutOf } from '../../shortcuts/shortcuts';
import { MESSAGE_WORDS } from './scene';
import { WALKTHROUGH_SHORTCUTS } from './sequence-shortcuts';
import { WalkthroughStore } from './walkthrough-store';

// Material Icons (Apache 2.0): "play_arrow".
const ICON = 'M8 5v14l11-7z';

/** Widgets that use these keys themselves. */
const OWN_KEYS = '[role=tab], [role=menu], [role^=menuitem], [role=separator], dialog';

/**
 * The panel of a walkthrough, where the inspector is otherwise: the current message or reference, the choice of
 * a branch and the buttons to go on. Each step is announced. It listens for the keys of the
 * walkthrough before the canvas and the toolbar get them.
 */
@Component({
  selector: 'cx-walkthrough-panel',
  // It changes nothing, so it stays where the document cannot be written.
  host: { 'data-reading': '' },
  imports: [CoversCanvas, HxButton, InspectorFrame],
  template: `
    <cx-inspector-frame
      cxCoversCanvas
      [icon]="icon"
      kind="Walkthrough"
      [name]="diagram().name"
      closable
      (closed)="walk.end()"
    >
      <div class="step" role="status" aria-live="polite" aria-atomic="true">
        @if (announced()) {
          @if (step(); as step) {
            <p class="count">{{ step.count }}</p>
            <p class="text">{{ step.text }}</p>
            <p>{{ step.way }}</p>
            @if (step.fragments) {
              <p class="fragments">{{ step.fragments }}</p>
            }
          } @else {
            <p class="count">Before the first message</p>
          }
          @if (walk.choice()) {
            @if (walk.choice()?.fragment === 'critical') {
              <p>Choose an option of the critical fragment, or go on without one.</p>
            } @else {
              <p>Choose a branch of the alt that follows.</p>
            }
          } @else if (!walk.canNext()) {
            <p>This is the end.</p>
          }
        }
      </div>
      @if (walk.choice(); as choice) {
        <div class="choices" role="group" aria-label="Branches">
          @for (branch of choice.branches; track $index) {
            <button hx-button type="button" data-branch (click)="choose($index)">
              {{ choiceName(choice.fragment, branch, $index) }}
            </button>
          }
        </div>
      }
      <div class="steps">
        <button
          hx-button
          size="small"
          type="button"
          data-walk="start"
          [attr.aria-disabled]="walk.canBack() ? null : true"
          (click)="walk.toStart()"
        >
          Start
        </button>
        <button
          hx-button
          size="small"
          type="button"
          data-walk="back"
          [attr.aria-disabled]="walk.canBack() ? null : true"
          (click)="walk.back()"
        >
          Back
        </button>
        <button
          #next
          hx-button
          size="small"
          type="button"
          data-walk="next"
          [attr.aria-disabled]="walk.canNext() ? null : true"
          (click)="walk.next()"
        >
          Next
        </button>
        <button
          hx-button
          size="small"
          type="button"
          data-walk="end"
          [attr.aria-disabled]="walk.canNext() ? null : true"
          (click)="walk.toEnd()"
        >
          End
        </button>
      </div>
      <button hx-button size="small" type="button" data-walk="exit" (click)="walk.end()">
        End walkthrough
      </button>
    </cx-inspector-frame>
  `,
  styles: `
    p {
      margin: 0;
    }
    .step {
      display: grid;
      gap: var(--h-space-1);
      overflow-wrap: anywhere;
    }
    .count,
    .fragments {
      color: var(--h-text-muted-color);
    }
    .text {
      font-weight: 700;
      white-space: pre-wrap;
    }
    .choices,
    .steps {
      display: flex;
      flex-wrap: wrap;
      gap: var(--h-space-2);
    }
    button[aria-disabled='true'] {
      opacity: 0.5;
      cursor: default;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WalkthroughPanel {
  protected readonly walk = inject(WalkthroughStore);
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly next = viewChild<unknown, ElementRef<HTMLButtonElement>>('next', {
    read: ElementRef,
  });

  protected readonly icon = ICON;
  protected readonly diagram = this.store.model;
  /** A live region only announces what is added to it once it is there. */
  protected readonly announced = signal(false);

  protected readonly step = computed(() => {
    const current = this.walk.current();
    if (!current) return undefined;
    const { entry, fragments } = current;
    const { steps, choice } = this.walk.walk();
    const name = (id: string) => this.diagram().participants.find((p) => p.id === id)?.name ?? id;
    const number = this.walk.position() + 1;
    // How many there are is not known before every branch is chosen.
    const of = choice ? '' : ` of ${steps.length}`;
    return {
      count: `${isRef(entry) ? 'Reference' : 'Message'} ${number}${of}`,
      text: isRef(entry)
        ? entry.ref
        : numberedText(entry.text || 'no text', messageNumbers(this.diagram()).get(entry.id)),
      way: isRef(entry)
        ? `reference over ${entry.over.map(name).join(', ')}`
        : `${MESSAGE_WORDS[entry.kind]} from ${name(entry.from)} to ${name(entry.to)}`,
      fragments: fragments.map(context).join(', '),
    };
  });

  constructor() {
    const onKey = (event: KeyboardEvent) => this.onKey(event);
    // Capturing, so that the arrows do not also select on the canvas.
    this.document.addEventListener('keydown', onKey, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onKey, true));
    afterNextRender(() => {
      this.announced.set(true);
      this.focusNext();
    });
    // The buttons of a choice take the focus with them when they go.
    effect(() => {
      if (!this.walk.choice()) untracked(() => this.keepFocus());
    });
  }

  protected choiceName(fragment: string, label: string | undefined, index: number): string {
    const critical = fragment === 'critical';
    if (critical && index === 0) return 'No option';
    if (label) return `[${label}]`;
    return critical ? `Option ${index}` : `Branch ${index + 1}`;
  }

  protected choose(branch: number): void {
    this.walk.choose(branch);
    this.focusNext();
  }

  private onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, WALKTHROUGH_SHORTCUTS);
    const target = event.target;
    // `shortcutOf` leaves a field its own keys.
    if (!shortcut) return;
    if (target instanceof Element && target.closest(OWN_KEYS)) return;
    if (!mayRun(event, { ...shortcut, repeats: true }, this.document)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat && !shortcut.repeats) return;
    if (shortcut.id === 'walk-exit') this.walk.end();
    else if (shortcut.id === 'walk-back') this.walk.back();
    else if (shortcut.id === 'walk-start') this.walk.toStart();
    else if (shortcut.id === 'walk-end') this.walk.toEnd();
    else if (this.walk.choice()) {
      this.element.nativeElement.querySelector<HTMLElement>('[data-branch]')?.focus();
    } else this.walk.next();
  }

  private focusNext(): void {
    afterNextRender(() => this.next()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  private keepFocus(): void {
    const focused = this.document.activeElement;
    if (focused?.hasAttribute('data-branch')) this.focusNext();
  }
}

const context = ({ fragment, label }: WalkContext): string =>
  label ? `${fragment} [${label}]` : fragment;
