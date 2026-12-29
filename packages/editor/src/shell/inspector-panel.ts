import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  output,
  afterNextRender,
} from '@angular/core';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { DOCKED_INSPECTOR } from '../inspector/docked-inspector';

/**
 * The inspector of the active document, docked: a program places it beside a `cx-shell` whose
 * `dockedInspector` is set. It says when nothing is selected, above what the kind shows then.
 */
@Component({
  selector: 'cx-inspector-panel',
  imports: [NgComponentOutlet],
  template: `
    @for (shown of documents(); track shown.document.id) {
      <p class="nothing" [class.selected]="shown.selection.ids().length > 0">
        Nothing is selected.
      </p>
      <ng-container
        *ngComponentOutlet="
          shown.document.module.inspector;
          injector: shown.injector;
          environmentInjector: shown.document.injector
        "
      />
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

  /** The active document as a list, so that another document gets another inspector. */
  protected readonly documents = computed(() => {
    const active = this.registry.active();
    return active ? [shownOf(active)] : [];
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyed = inject(DestroyRef);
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
