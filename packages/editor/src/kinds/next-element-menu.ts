import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { HxMenu, type HxMenuItem } from '@gravionlabs/helix-ui';
import type { CanvasOpenLine } from '../canvas/canvas-model';

/** One type of element the menu offers. */
export interface NextElement<T extends string> {
  readonly type: T;
  readonly label: string;
}

/**
 * The menu that opens where a line was let go on the empty canvas, ahead of the selected element for
 * Shift+N, or to insert into a line, for whatever kind: it asks which element to add. The first one
 * is chosen already. It adds nothing itself.
 */
@Component({
  selector: 'cx-next-element-menu',
  imports: [HxMenu],
  template: `<hx-menu popup [ariaLabel]="label()" [model]="items()" (hidden)="onHidden()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextElementMenu<T extends string> {
  /** The name of the menu for screen readers. */
  readonly label = input.required<string>();
  readonly elements = input.required<readonly NextElement<T>[]>();
  /** An element was chosen; the menu is closed and has given the focus back. */
  readonly chosen = output<{ readonly line: CanvasOpenLine; readonly type: T }>();

  private readonly document = inject(DOCUMENT);
  private readonly menu = viewChild.required(HxMenu);
  private line: CanvasOpenLine | undefined;
  private returnFocus: HTMLElement | undefined;
  private opening: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  protected readonly items = computed<HxMenuItem[]>(() =>
    this.elements().map(({ type, label }) => ({ label, command: () => this.choose(type) })),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.opening);
    });
  }

  /** Opens the menu for this line; `returnFocus` gets the focus when it closes. */
  open(line: CanvasOpenLine, returnFocus: HTMLElement): void {
    clearTimeout(this.opening);
    this.menu().hide(false);
    this.line = line;
    this.returnFocus = returnFocus;
    // The release of the line is followed by a click, which would close an open menu.
    this.opening = setTimeout(() => this.menu().showAt(line.point, returnFocus));
  }

  private choose(type: T): void {
    const line = this.line;
    if (!line) return;
    // After the menu has given the focus back, so that a field for the name keeps it.
    queueMicrotask(() => {
      if (!this.destroyed) this.chosen.emit({ line, type });
    });
  }

  /** Closed by a click elsewhere or Tab the focus may be nowhere: the diagram takes it then. */
  protected onHidden(): void {
    setTimeout(() => {
      const active = this.document.activeElement;
      if (active && active !== this.document.body) return;
      this.returnFocus?.focus({ preventScroll: true });
    });
  }
}
