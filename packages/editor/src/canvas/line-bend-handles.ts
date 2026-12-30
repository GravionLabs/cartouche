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
  input,
  output,
  signal,
  type Signal,
  untracked,
} from '@angular/core';
import { bendRemoved, type Rect } from '@gravionlabs/cartouche-format';
import { DocumentStore } from '../documents/document-store';
import { Selection } from '../documents/view-state';
import {
  type BendHandle,
  bendHandles,
  bendKey,
  bendsWith,
  draggedBends,
  HANDLE_SIZE,
} from './bend-drag';
import type { CanvasBends, CanvasConnection, CanvasPoint } from './canvas-model';
import { isFar, pointOf } from './gesture';
import { GridPreference } from './grid-preference';
import { ViewMode } from './view-mode';

/** What the handles need of the canvas they are on. */
export interface HandleCanvas {
  readonly scale: Signal<number>;
  readonly dragging: Signal<boolean>;
  doubleClicked(): boolean;
  reveal(rect: Rect, animated?: boolean): void;
}

/** A handle under a pressed pointer. */
interface Held {
  readonly handle: BendHandle;
  readonly lineId: string;
  /** The bends at the press; what a drag makes of them is reported, but only its end counts. */
  readonly bends: readonly CanvasPoint[];
  readonly model: unknown;
  readonly pointerId: number;
  readonly from: CanvasPoint;
  readonly dragged: boolean;
  /** It changes nothing any more, but holds the pointer until the release. */
  readonly givenUp: boolean;
}

const STEPS: Readonly<Record<string, CanvasPoint>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** What would move the view or an element, or change the document, while a handle is held. */
const HELD_OFF = ['wheel', 'touchstart', 'mousedown', 'pointerdown', 'keydown'] as const;

/**
 * The handles of the only selected line, if that has `bends`: one on each bend, to drag it, and a
 * smaller one in the middle of each piece, to drag a new bend out of it. A double click on a bend or
 * Delete removes it, the arrows move it, and Enter on a middle adds one there. None in view mode and
 * in a locked document.
 *
 * It changes nothing itself: `dragged` says what the bends would be during a drag, `changed` what
 * they are to be. Until a held handle is let go, it keeps wheel, keys and other pointers off the
 * canvas.
 *
 * It lies in the layer of the nodes, whose zoom it takes back, so that a handle is as large at every
 * zoom.
 */
@Component({
  selector: 'cx-line-bend-handles',
  host: {
    // The context menu on a handle is that of the line.
    '[attr.data-cx-id]': 'line()?.id ?? null',
    '(pointerdown)': '$event.stopPropagation()',
    '(mousedown)': '$event.stopPropagation()',
    '(touchstart)': '$event.stopPropagation()',
    '(dblclick)': '$event.stopPropagation()',
  },
  template: `
    @for (handle of handles(); track handle.key) {
      <button
        type="button"
        [class.middle]="handle.adds"
        [attr.data-handle]="handle.key"
        [attr.aria-label]="nameOf(handle)"
        [style.width.px]="size"
        [style.height.px]="size"
        [style.transform]="placeOf(handle)"
        (pointerdown)="onPress($event, handle)"
        (click)="onClick($event, handle)"
        (dblclick)="onDoubleClick(handle)"
        (keydown)="onKey($event, handle)"
        (focus)="onFocus(handle)"
      ></button>
    }
  `,
  styles: `
    :host {
      position: absolute;
      top: 0;
      left: 0;
      /* Over the cards, which may lie close to a bend. */
      z-index: 1;
      pointer-events: none;
    }

    button {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 1;
      display: grid;
      place-items: center;
      padding: 0;
      background: transparent;
      border: 0;
      border-radius: 50%;
      transform-origin: 0 0;
      pointer-events: auto;
      touch-action: none;
      cursor: move;
    }

    /* Where a piece is short, the bend is on top. */
    button.middle {
      z-index: 0;
    }

    button::before {
      content: '';
      box-sizing: border-box;
      width: 12px;
      height: 12px;
      background: var(--h-surface-card);
      border: 2px solid var(--h-primary-color);
      border-radius: 50%;
    }

    button.middle::before {
      width: 8px;
      height: 8px;
    }

    button:hover::before {
      background: var(--h-primary-color);
    }

    button:focus-visible {
      outline: 2px solid var(--h-focus-ring-color);
      outline-offset: -2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineBendHandles {
  readonly lines = input.required<readonly CanvasConnection[]>();
  readonly canvas = input.required<HandleCanvas>();
  /** No handles, as while a text of a line is typed: its field is where they are. */
  readonly off = input(false);

  /** What the bends would be if the drag ended now; `undefined` once it is over. */
  readonly dragged = output<CanvasBends | undefined>();
  readonly changed = output<CanvasBends>();

  protected readonly size = HANDLE_SIZE;

  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  private readonly selection = inject(Selection, { optional: true });
  private readonly store = inject(DocumentStore, { optional: true });

  private readonly held = signal<Held | undefined>(undefined);
  /** Ends the listeners of a held handle. */
  private release: AbortController | undefined;
  /** The last two pressed bends, as a double click may begin on what lay there before. */
  private presses: readonly string[] = [];
  /** The focus comes from a pointer, which is on the handle already. */
  private byPointer = false;

  protected readonly line = computed(() => {
    const [id, ...more] = this.selection?.ids() ?? [];
    if (id === undefined || more.length > 0) return undefined;
    const line = this.lines().find((candidate) => candidate.id === id);
    if (!line?.path || !line.bends) return undefined;
    return this.off() || this.viewMode.on() || this.store?.locked() ? undefined : line;
  });

  protected readonly handles = computed(() => {
    const line = this.line();
    // While anything else is dragged, the line may be on another way than its path.
    if (!line || (this.canvas().dragging() && !this.held())) return [];
    return bendHandles(line, this.canvas().scale());
  });

  constructor() {
    effect(() => {
      if (this.isStale(this.held())) untracked(() => this.giveUp());
    });
    const onTab = (event: KeyboardEvent) => this.onTab(event);
    this.document.addEventListener('keydown', onTab, true);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('keydown', onTab, true);
      this.release?.abort();
    });
  }

  protected nameOf({ adds, index }: BendHandle): string {
    const bends = this.line()?.bends?.length ?? 0;
    return adds
      ? `Add a bend in piece ${index + 1} of ${bends + 1}`
      : `Bend ${index + 1} of ${bends}`;
  }

  protected placeOf({ at }: BendHandle): string {
    return `translate(${at.x}px, ${at.y}px) scale(${1 / this.canvas().scale()}) translate(-50%, -50%)`;
  }

  protected onPress(event: PointerEvent, handle: BendHandle): void {
    const line = this.line();
    // With Ctrl it opens the context menu on macOS.
    if (!line || this.held() || event.button !== 0 || !event.isPrimary || event.ctrlKey) return;
    this.byPointer = true;
    this.presses = [...this.presses.slice(-1), `${line.id} ${handle.key}`];
    // Before the model is kept: a field that is left may change it. A middle takes no key but Enter,
    // so after a click on one the keys stay with the diagram.
    if (handle.adds) this.focusDiagram();
    else (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    this.held.set({
      handle,
      lineId: line.id,
      bends: line.bends!,
      model: this.store?.model(),
      pointerId: event.pointerId,
      from: pointOf(event),
      dragged: false,
      givenUp: false,
    });
    this.hold();
  }

  /** On the window, to come before all others: the pointer may be anywhere. */
  private hold(): void {
    this.release = new AbortController();
    const { signal } = this.release;
    const window = this.document.defaultView!;
    const first = { capture: true, signal };
    window.addEventListener('pointermove', (event) => this.onMove(event), first);
    window.addEventListener('pointerup', (event) => this.onUp(event), first);
    window.addEventListener(
      'pointercancel',
      (event) => {
        if (event.pointerId === this.held()?.pointerId) this.lose();
      },
      first,
    );
    // Not in the capture phase, where it would also be that of every element.
    window.addEventListener('blur', () => this.lose(), { signal });
    for (const type of HELD_OFF) {
      window.addEventListener(type, (event) => this.holdOff(event), { ...first, passive: false });
    }
  }

  private holdOff(event: Event): void {
    event.stopPropagation();
    // The browser makes the clicks of a finger only of a `touchstart` that was let through.
    if (event.type !== 'touchstart' && event.type !== 'pointerdown') event.preventDefault();
    if (event instanceof KeyboardEvent && event.key === 'Escape') this.giveUp();
  }

  private onMove(event: PointerEvent): void {
    const held = this.held();
    if (!held || event.pointerId !== held.pointerId) return;
    if (event.buttons === 0) {
      // It was let go where nobody could tell.
      this.lose();
      return;
    }
    if (held.givenUp || (!held.dragged && !isFar(held.from, pointOf(event)))) return;
    if (this.isStale(held)) {
      this.giveUp();
      return;
    }
    if (!held.dragged) this.held.set({ ...held, dragged: true });
    this.dragged.emit({ id: held.lineId, bends: this.bendsAt(held, event) });
  }

  private onUp(event: PointerEvent): void {
    const held = this.held();
    if (!held || event.pointerId !== held.pointerId) return;
    if (this.isStale(held)) this.giveUp();
    const { dragged, givenUp } = this.held()!;
    this.letGo();
    if (!dragged || givenUp) return;
    this.dragged.emit(undefined);
    const bends = this.bendsAt(held, event);
    if (bends === held.bends) return;
    this.changed.emit({ id: held.lineId, bends });
    this.focus(bendKey(held.handle.index));
  }

  private bendsAt({ bends, handle, from }: Held, event: PointerEvent): readonly CanvasPoint[] {
    const gap = event.altKey ? undefined : this.gap();
    return draggedBends(bends, handle, from, pointOf(event), this.canvas().scale(), gap);
  }

  private gap(): number | undefined {
    return this.grid.snap() ? this.grid.gap() : undefined;
  }

  /** Whether the document or the selection has changed under a held handle. */
  private isStale(held: Held | undefined): boolean {
    return (
      !!held &&
      !held.givenUp &&
      (this.line()?.id !== held.lineId || this.store?.model() !== held.model)
    );
  }

  private giveUp(): void {
    const held = this.held();
    if (!held || held.givenUp) return;
    this.held.set({ ...held, givenUp: true });
    if (held.dragged) this.dragged.emit(undefined);
  }

  /** The pointer is gone without a release. */
  private lose(): void {
    this.giveUp();
    this.letGo();
  }

  private letGo(): void {
    this.release?.abort();
    this.held.set(undefined);
  }

  protected onClick(event: MouseEvent, handle: BendHandle): void {
    const line = this.line();
    // Only by key or a screen reader; a click with a pointer adds nothing, nor does the end of a drag,
    // which a browser may report as a click without a count.
    const pointed = event.detail !== 0 || !!(event as PointerEvent).pointerType;
    if (!line || !handle.adds || pointed) return;
    this.byPointer = false;
    const bends = bendsWith(line.bends!, handle, handle.at, this.gap());
    this.changed.emit({ id: line.id, bends });
    this.focus(bendKey(handle.index));
  }

  protected onDoubleClick(handle: BendHandle): void {
    const [first, second] = this.presses;
    if (handle.adds || first !== second || !this.canvas().doubleClicked()) return;
    this.presses = [];
    this.remove(handle);
    this.focusDiagram();
  }

  private remove({ index }: BendHandle): void {
    const line = this.line();
    if (line) this.changed.emit({ id: line.id, bends: bendRemoved(line.bends!, index) });
  }

  /** The keys of the diagram that belong to a handle here; Enter and Space still press it. */
  protected onKey(event: KeyboardEvent, handle: BendHandle): void {
    this.byPointer = false;
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
    if (altKey || ctrlKey || metaKey) return;
    if (key === 'Tab') {
      this.leave(event, handle);
      return;
    }
    const step = STEPS[key];
    if (key === 'Enter' || key === ' ') event.stopPropagation();
    else if (key === 'Escape' || key === 'Delete' || key === 'Backspace' || step) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (key === 'Escape') this.focusDiagram();
    if (handle.adds || shiftKey) return;
    if (step) this.step(handle, step);
    else if ((key === 'Delete' || key === 'Backspace') && !event.repeat) {
      const last = this.line()!.bends!.length - 1;
      this.remove(handle);
      this.focus(last === 0 ? 'middle-0' : bendKey(Math.min(handle.index, last - 1)));
    }
  }

  private step(handle: BendHandle, { x, y }: CanvasPoint): void {
    const { id, bends } = this.line()!;
    const by = this.grid.gap();
    const to = { x: handle.at.x + x * by, y: handle.at.y + y * by };
    const moved = bendsWith(bends!, handle, to, this.gap());
    this.changed.emit({ id, bends: moved });
    this.reveal(moved[handle.index]!);
  }

  /**
   * Tab from the diagram goes to the handles first: the groups, which come before them, would take
   * the selection and with it the handles.
   */
  private onTab(event: KeyboardEvent): void {
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
    if (key !== 'Tab' || altKey || ctrlKey || metaKey || shiftKey) return;
    const [first] = this.buttons();
    if (!first || event.target !== this.flow()) return;
    event.preventDefault();
    this.byPointer = false;
    first.focus({ preventScroll: true });
  }

  /** From the first handle back to the diagram, and from the last one on to the groups. */
  private leave(event: KeyboardEvent, handle: BendHandle): void {
    const handles = this.handles();
    const end = event.shiftKey ? handles[0] : handles.at(-1);
    if (handle.key !== end?.key) return;
    const next = event.shiftKey
      ? this.flow()
      : this.flow()?.querySelector<HTMLElement>('.f-group[tabindex="0"]');
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
  }

  /** The browser cannot scroll to it, see canvas.css. */
  protected onFocus({ at }: BendHandle): void {
    if (!this.byPointer) this.reveal(at);
  }

  private reveal({ x, y }: CanvasPoint): void {
    const size = HANDLE_SIZE / this.canvas().scale();
    const rect = { x: x - size / 2, y: y - size / 2, width: size, height: size };
    this.canvas().reveal(rect, false);
  }

  /** Once it is drawn. */
  private focus(key: string): void {
    afterNextRender(
      () =>
        this.buttons()
          .find((button) => button.dataset['handle'] === key)
          ?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  private focusDiagram(): void {
    this.flow()?.focus({ preventScroll: true });
  }

  private flow(): HTMLElement | null {
    return this.element.closest<HTMLElement>('f-flow');
  }

  private buttons(): HTMLButtonElement[] {
    return [...this.element.querySelectorAll('button')];
  }
}
