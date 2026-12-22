import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
} from '@angular/core';
import { HxTabBar } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { HOST } from '../host/host-token';

const DISCARD = 'discard';

/**
 * One tab per open document, with its name and a mark for unsaved changes. The keyboard works as in
 * `hx-tab-bar`: arrows, Home and End change the tab, Delete closes it. What is put inside sits at
 * the end of the bar.
 */
@Component({
  selector: 'cx-document-tabs',
  imports: [HxTabBar],
  template: `
    <hx-tab-bar
      ariaLabel="Open documents"
      modifiedLabel="Unsaved changes"
      [tabs]="tabs()"
      [value]="registry.activeId()"
      (valueChange)="activate($event)"
      (closed)="close($event)"
    >
      <ng-content />
    </hx-tab-bar>
  `,
  // The tabs of Ariadne: rounded at the top, the active one joined to the canvas with a bar above.
  styles: `
    :host {
      display: block;
      flex: none;
      --h-tabbar-min-height: 2.5rem;
      --h-tabbar-tab-focus-ring-width: 2px;
      --h-tabbar-tab-focus-ring-offset: -3px;
      --h-tabbar-tab-active-background: var(--h-surface-panel);
    }
    :host ::ng-deep .hx-tab-bar {
      padding: var(--h-space-1) var(--h-space-3) 0;
    }
    :host ::ng-deep .hx-tab-bar-tab {
      border: 1px solid transparent;
      border-bottom: 0;
      border-radius: var(--h-content-border-radius) var(--h-content-border-radius) 0 0;
    }
    :host ::ng-deep .hx-tab-bar-tab-active {
      border-color: var(--h-tabbar-tab-border-color);
      box-shadow: inset 0 var(--h-tabbar-active-bar-height) 0 var(--h-tabbar-active-bar-background);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentTabs {
  protected readonly registry = inject(DocumentRegistry);
  private readonly host = inject(HOST);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly asking = new Set<string>();

  protected readonly tabs = computed(() =>
    this.registry.documents().map(({ id, store }) => ({
      id,
      label: store.name(),
      modified: store.dirty(),
    })),
  );

  protected activate(id: string | null): void {
    if (id !== null) this.registry.activate(id);
  }

  /** A document with unsaved changes is only closed when the user agrees to lose them. */
  protected async close(id: string): Promise<void> {
    const document = this.registry.documents().find((open) => open.id === id);
    if (!document || this.asking.has(id)) return;
    const asked = document.store.dirty();
    if (asked) {
      this.asking.add(id);
      try {
        const answer = await this.host.confirm({
          title: 'Unsaved changes',
          message: `"${document.store.name()}" has unsaved changes. Closing it loses them.`,
          answers: [
            { id: DISCARD, label: 'Discard changes' },
            { id: 'cancel', label: 'Cancel' },
          ],
        });
        if (answer !== DISCARD) {
          this.focus(id);
          return;
        }
      } finally {
        this.asking.delete(id);
      }
    }
    this.registry.close(id);
    if (asked) this.focus(this.registry.activeId());
  }

  /**
   * After a question the focus goes back to a tab: `hx-tab-bar` has moved it to the neighbour of the
   * tab to close, whether that one closes or not.
   */
  private focus(id: string | null): void {
    afterNextRender(
      () => {
        const index = this.registry.documents().findIndex((document) => document.id === id);
        this.element.nativeElement.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus();
      },
      { injector: this.injector },
    );
  }
}
