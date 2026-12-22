import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  ViewEncapsulation,
} from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { Icon } from '../shell/icon';

// Material Icons (Apache 2.0): "expand_more", "expand_less" and "delete".
const EXPAND = 'M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z';
const COLLAPSE = 'm12 8-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z';
const DELETE = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

/**
 * The frame of the inspector of every kind, a floating panel after Ariadne's: an icon, the kind of
 * what is shown and its name at the top, the content, and delete at the bottom. The content is the
 * `cx-inspector-section`s and fields of the kind; a `label` with `class="field"` puts its text above
 * its field.
 *
 * It tells the canvas of its document that it hides a part of it.
 *
 * A field commits on `change`. The frame has that happen before a press elsewhere changes what is
 * shown, and before the file is saved.
 */
@Component({
  selector: 'cx-inspector-frame',
  imports: [Icon],
  template: `
    <header class="header">
      <span class="badge"><cx-icon [path]="icon()" /></span>
      <div class="heading">
        <span class="kind">{{ kind() }}</span>
        <h2>{{ name() }}</h2>
      </div>
      @if (collapsible()) {
        <button
          type="button"
          class="icon-button toggle"
          [attr.aria-label]="open() ? 'Collapse the inspector' : 'Expand the inspector'"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        >
          <cx-icon [path]="open() ? collapseIcon : expandIcon" />
        </button>
      }
      @if (closable()) {
        <button type="button" class="icon-button close" aria-label="Close" (click)="closed.emit()">
          <cx-icon name="close" />
        </button>
      }
    </header>
    @if (open()) {
      <div class="content"><ng-content /></div>
      @if (deleteLabel(); as label) {
        <footer class="footer">
          <button type="button" class="ghost danger" (click)="deleted.emit()">
            <cx-icon [path]="deleteIcon" />
            {{ label }}
          </button>
        </footer>
      }
    }
  `,
  styleUrl: './inspector-frame.css',
  // The styles are for the fields a kind puts inside; every rule starts with `cx-inspector-frame`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKey($event)' },
})
export class InspectorFrame {
  /** The `d` of a 24×24 SVG path. */
  readonly icon = input.required<string>();
  /** The kind of what is shown, e.g. `Class`. */
  readonly kind = input.required<string>();
  readonly name = input.required<string>();
  /** The content can be folded away, and starts so. */
  readonly collapsible = input(false, { transform: booleanAttribute });
  readonly closable = input(false, { transform: booleanAttribute });
  /** The button at the bottom; none without it. */
  readonly deleteLabel = input<string>();
  readonly closed = output<void>();
  readonly deleted = output<void>();

  protected readonly open = linkedSignal(() => !this.collapsible());
  protected readonly expandIcon = EXPAND;
  protected readonly collapseIcon = COLLAPSE;
  protected readonly deleteIcon = DELETE;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

  constructor() {
    const controls = inject(CanvasControls, { optional: true });
    controls?.cover(this.element.nativeElement);
    // Before the canvas, which keeps the focus where it is, changes the selection.
    const leave = (event: Event) => {
      const host = this.element.nativeElement;
      if (host.contains(event.target as Node)) return;
      const focused = this.document.activeElement as HTMLElement | null;
      if (focused && host.contains(focused)) focused.blur();
    };
    this.document.addEventListener('pointerdown', leave, true);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('pointerdown', leave, true);
      controls?.uncover(this.element.nativeElement);
    });
  }

  protected onKey(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (key !== 's' && key !== 'o')) return;
    event.target?.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
