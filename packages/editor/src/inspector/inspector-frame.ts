import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { Icon } from '../shell/icon';
import { commitOnFileKey, commitOnPressElsewhere } from './commit-fields';
import { DOCKED_INSPECTOR } from './docked-inspector';

// Material Icons (Apache 2.0): "delete".
const DELETE = 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z';

/**
 * The frame of the inspector of every kind, a panel after Ariadne's: an icon, the kind of
 * what is shown and its name at the top, the content, and delete at the bottom. The content is the
 * `cx-inspector-section`s and fields of the kind; a `label` with `class="field"` puts its text above
 * its field.
 *
 * Where it floats over the canvas, it tells the canvas of its document that it hides a part of it,
 * and that it comes with a selection; docked beside the canvas ({@link DOCKED_INSPECTOR}) it does
 * not.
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
      @if (closable()) {
        <button type="button" class="icon-button close" aria-label="Close" (click)="closed.emit()">
          <cx-icon name="close" />
        </button>
      }
    </header>
    <div class="content"><ng-content /></div>
    @if (deleteLabel(); as label) {
      <footer class="footer">
        <button type="button" class="ghost danger" (click)="deleted.emit()">
          <cx-icon [path]="deleteIcon" />
          {{ label }}
        </button>
      </footer>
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
  readonly closable = input(false, { transform: booleanAttribute });
  /** The button at the bottom; none without it. */
  readonly deleteLabel = input<string>();
  readonly closed = output<void>();
  readonly deleted = output<void>();

  protected readonly deleteIcon = DELETE;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

  constructor() {
    const docked = inject(DOCKED_INSPECTOR, { optional: true });
    const controls = docked ? null : inject(CanvasControls, { optional: true });
    controls?.cover(this.element.nativeElement, true, true);
    const release = commitOnPressElsewhere(this.document, this.element.nativeElement);
    inject(DestroyRef).onDestroy(() => {
      release();
      controls?.uncover(this.element.nativeElement);
    });
  }

  protected onKey(event: KeyboardEvent): void {
    commitOnFileKey(event);
  }
}
