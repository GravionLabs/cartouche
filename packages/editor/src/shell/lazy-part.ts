import {
  type Binding,
  ChangeDetectionStrategy,
  Component,
  type ComponentRef,
  DestroyRef,
  inject,
  input,
  type OnInit,
  PendingTasks,
  signal,
  type Type,
  ViewContainerRef,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { loadChunk } from '../documents/load-reader';

/**
 * A component of a lazy chunk, put next to this element once it is loaded. When the chunk does not
 * arrive, this says so and offers to try again, which `@defer` cannot.
 */
@Component({
  selector: 'cx-lazy',
  imports: [HxButton],
  template: `
    @if (failed()) {
      <p class="cx-compact" role="alert">
        {{ message() }} Check your connection and try again.
        <button hx-button type="button" variant="text" data-retry (click)="retry()">
          Try again
        </button>
      </p>
    }
  `,
  styles: `
    :host:empty {
      display: none;
    }
    p {
      margin: 0;
      padding: var(--h-space-2) var(--h-space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyPart implements OnInit {
  readonly load = input.required<() => Promise<Type<unknown>>>();
  /** The inputs and outputs of the component. */
  readonly bindings = input<Binding[]>([]);
  /** What could not be loaded. */
  readonly message = input.required<string>();

  private readonly container = inject(ViewContainerRef);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly created = signal<ComponentRef<unknown> | null>(null);
  protected readonly failed = signal(false);
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.created()?.destroy();
    });
  }

  ngOnInit(): void {
    void this.retry();
  }

  /** The component, once it is there. */
  instance(): unknown {
    return this.created()?.instance;
  }

  protected async retry(): Promise<void> {
    this.failed.set(false);
    // As `@defer` does: the application is not stable while the chunk is on its way.
    const done = this.pendingTasks.add();
    try {
      const component = await loadChunk(this.load());
      if (this.destroyed) return;
      this.created.set(this.container.createComponent(component, { bindings: this.bindings() }));
    } catch {
      this.failed.set(true);
    } finally {
      done();
    }
  }
}
