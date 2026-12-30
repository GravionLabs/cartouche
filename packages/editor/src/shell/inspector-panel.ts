import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  output,
  afterNextRender,
  untracked,
} from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { DOCKED_INSPECTOR } from '../inspector/docked-inspector';
import { DocumentInspector } from '../inspector/document-inspector';

/**
 * The inspector of the active document, docked: a program places it beside a `cx-shell` whose
 * `dockedInspector` is set. It says when nothing is selected, above what the kind shows then.
 */
@Component({
  selector: 'cx-inspector-panel',
  imports: [DocumentInspector],
  template: `
    @for (shown of documents(); track shown.document.id) {
      <p class="nothing" [class.selected]="shown.selection.ids().length > 0">
        Nothing is selected.
      </p>
      <cx-document-inspector [document]="shown.document" [injector]="shown.injector" />
    } @empty {
      <p class="nothing">Nothing is selected.</p>
    }
  `,
  styleUrl: './inspector-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InspectorPanel {
  private readonly registry = inject(DocumentRegistry);

  /**
   * The inspector has come to show something that is followed rather than edited, such as a
   * walkthrough (`data-reading`): a program that has the panel closed or showing something else
   * shows it.
   */
  readonly reading = output<void>();

  /** A field of the inspector is about to be typed in: the program shows it as for {@link reading}. */
  readonly editing = output<void>();

  /** The active document as a list, so that another document gets another inspector. */
  protected readonly documents = computed(() => {
    const active = this.registry.active();
    return active ? [shownOf(active)] : [];
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyed = inject(DestroyRef);
    effect(() => {
      const controls = this.registry.active()?.injector.get(CanvasControls);
      if (controls?.fieldWanted()) untracked(() => this.editing.emit());
    });
    afterNextRender(() => {
      let read = false;
      const check = () => {
        const reads = element.querySelector('[data-reading]') !== null;
        if (reads && !read) this.reading.emit();
        read = reads;
      };
      const observer = new MutationObserver(check);
      observer.observe(element, { childList: true, subtree: true });
      destroyed.onDestroy(() => observer.disconnect());
      check();
    });
  }
}

function shownOf(document: OpenDocument) {
  return {
    document,
    selection: document.injector.get(Selection),
    injector: Injector.create({
      providers: [{ provide: DOCKED_INSPECTOR, useValue: true }],
      parent: document.injector,
    }),
  };
}
