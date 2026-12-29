import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  inputBinding,
  output,
  outputBinding,
  viewChild,
} from '@angular/core';
import { DocumentRegistry } from '../documents/document-registry';
import { LazyPart } from './lazy-part';
import { SOURCE_PANEL } from './source-panel-loader';
import { SourcePanelState } from './source-panel-state';

/**
 * The source panel of the active document, docked: a program places it beside a `cx-shell` whose
 * `dockedSource` is set. Its chunk is loaded once this is there. The shell reads what was typed in
 * it before it saves.
 */
@Component({
  selector: 'cx-docked-source-panel',
  imports: [LazyPart],
  template: `
    @for (document of documents(); track document.id) {
      <cx-lazy
        [load]="sourcePanel"
        [bindings]="bindings"
        message="The source panel could not be loaded."
      />
    } @empty {
      <p class="cx-compact">No document is open.</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      /* The source panel is as wide as the place it is in. */
      --cx-source-width: 100%;
    }
    :host ::ng-deep cx-source-panel {
      flex: 1;
      border-left: 0;
    }
    p {
      margin: 0;
      padding: var(--h-space-3);
      color: var(--h-text-muted-color);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DockedSourcePanel {
  private readonly registry = inject(DocumentRegistry);
  private readonly lazy = viewChild(LazyPart);

  /** The button of the source panel that closes it was chosen. */
  readonly closed = output<void>();

  /** The active document as a list, so that another document gets another panel. */
  protected readonly documents = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  protected readonly sourcePanel = inject(SOURCE_PANEL);
  protected readonly bindings = [
    inputBinding('document', () => this.documents()[0]),
    outputBinding('closed', () => this.closed.emit()),
  ];

  constructor() {
    const forget = inject(SourcePanelState).registerFlush(() =>
      (this.lazy()?.instance() as { flush(): void } | undefined)?.flush(),
    );
    inject(DestroyRef).onDestroy(forget);
  }
}
