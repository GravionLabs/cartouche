import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  Injector,
} from '@angular/core';
import { HxTabBar } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { SETTINGS_TAB, SETTINGS_TAB_ID } from '../documents/settings-tab';
import { HOST } from '../host/host-token';
import {
  alternativeOf,
  mayRun,
  type Shortcut,
  shortcutOf,
  SHORTCUTS,
} from '../shortcuts/shortcuts';

const DISCARD = 'discard';
const TAB_SHORTCUTS = SHORTCUTS.filter(({ group }) => group === 'Documents');

interface Named {
  readonly name: string;
  readonly location?: string;
}

/**
 * The name, and for a file whose name another tab has too also its folder: as many folders, from the
 * nearest one on, as it takes to tell them apart.
 */
function labelOf({ name, location }: Named, all: readonly Named[]): string {
  if (location === undefined || all.filter((tab) => tab.name === name).length < 2) return name;
  const folders = (path: string) => path.split(/[\\/]/).slice(0, -1);
  const own = folders(location);
  const others = all
    .filter((tab) => tab.name === name && tab.location !== location)
    .flatMap((tab) => (tab.location === undefined ? [] : [folders(tab.location)]));
  const tail = (parts: readonly string[], length: number) => parts.slice(-length).join('/');
  let length = 1;
  while (length < own.length && others.some((o) => tail(o, length) === tail(own, length))) length++;
  return own.length === 0 ? name : `${tail(own, length)}/${name}`;
}

/**
 * One tab per open document, with its name and a mark for unsaved changes; the tooltip says where
 * its file is, and tabs of the same name also show their folder. The keyboard works as in
 * `hx-tab-bar`: arrows, Home and End change the tab, Delete closes it. Its shortcuts change and close
 * the tab from anywhere outside a field. The settings tab, when open, is the last one and behaves
 * like the others, but is never marked. What is put inside sits at the end of the bar.
 */
@Component({
  selector: 'cx-document-tabs',
  imports: [HxTabBar],
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    <hx-tab-bar
      ariaLabel="Open documents"
      modifiedLabel="Unsaved changes"
      [tabs]="tabs()"
      [value]="registry.shownTab()"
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
      /* The height of a tab; the padding above and the line below come on top. */
      --h-tabbar-min-height: 32px;
      --h-tabbar-tab-max-width: 240px;
      --h-tabbar-close-size: 24px;
      --h-tabbar-tab-focus-ring-width: 2px;
      --h-tabbar-tab-focus-ring-offset: -3px;
      --h-tabbar-tab-active-background: var(--h-surface-panel);
    }
    :host ::ng-deep .hx-tab-bar {
      padding: var(--h-space-1) var(--h-space-3) 0;
    }
    :host ::ng-deep .hx-tab-bar-tab {
      box-sizing: border-box;
      font-size: 13px;
      border: 1px solid transparent;
      border-bottom: 0;
      border-radius: var(--h-content-border-radius) var(--h-content-border-radius) 0 0;
    }
    :host ::ng-deep .hx-tab-bar-modified {
      background: var(--cx-unsaved-color);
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
  private readonly settings = inject(SETTINGS_TAB);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly page = inject(DOCUMENT);
  private readonly asking = new Set<string>();

  protected readonly tabs = computed(() => {
    const open = this.registry.documents().map(({ id, store }) => ({
      id,
      name: store.name(),
      location: store.file()?.location,
      modified: store.dirty(),
    }));
    const documents = open.map((tab) => ({
      id: tab.id,
      label: labelOf(tab, open),
      title: tab.location ?? tab.name,
      modified: tab.modified,
    }));
    if (!this.registry.settingsOpen()) return documents;
    const label = this.settings?.label ?? '';
    return [...documents, { id: SETTINGS_TAB_ID, label, title: label, modified: false }];
  });

  protected activate(id: string | null): void {
    // The tabs may name the one shown again, which is no choice of the user.
    if (id !== null && id !== this.registry.shownTab()) this.registry.showTab(id);
  }

  protected onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, TAB_SHORTCUTS);
    if (!shortcut || this.page.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (mayRun(event, shortcut, this.page)) this.run(shortcut, event);
  }

  private run(shortcut: Shortcut, event: KeyboardEvent): void {
    const tabs = this.registry.tabIds();
    const active = this.registry.shownTab();
    const at = tabs.indexOf(active ?? '');
    const show = (index: number) => this.activate(tabs[index] ?? null);
    switch (shortcut.id) {
      case 'tab-number':
        return show(alternativeOf(event, shortcut));
      case 'tab-last':
        return show(tabs.length - 1);
      case 'tab-previous':
        return show((at - 1 + tabs.length) % tabs.length);
      case 'tab-next':
        return show((at + 1) % tabs.length);
      case 'tab-close':
        if (active !== null) void this.close(active);
    }
  }

  /** A document with unsaved changes is only closed when the user agrees to lose them. */
  async close(id: string): Promise<void> {
    if (id === SETTINGS_TAB_ID) {
      this.registry.closeSettings();
      return;
    }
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
    if (asked) this.focus(this.registry.shownTab());
  }

  /**
   * After a question the focus goes back to a tab: `hx-tab-bar` has moved it to the neighbour of the
   * tab to close, whether that one closes or not.
   */
  private focus(id: string | null): void {
    afterNextRender(
      () => {
        const index = this.registry.tabIds().indexOf(id ?? '');
        this.element.nativeElement.querySelectorAll<HTMLElement>('[role=tab]')[index]?.focus();
      },
      { injector: this.injector },
    );
  }
}
