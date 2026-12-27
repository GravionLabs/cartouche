import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  classDiagramEditor,
  DocumentRegistry,
  GRID_SIZE_STORAGE_KEY,
  GRID_SNAP_STORAGE_KEY,
  GridPreference,
  MenuCommands,
  Theme,
  THEME_STORAGE_KEY,
} from '@gravionlabs/cartouche-editor';
import { HxSettingsRegistry, type HxSettingItem } from '@gravionlabs/helix-app';
import { appImportsSettled } from '../../testing/settle-imports';
import { App } from '../app';
import { appConfig } from '../app.config';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('the settings of the app', () => {
  const setWidth = (width: number) =>
    Object.defineProperty(window, 'innerWidth', {
      value: width,
      configurable: true,
      writable: true,
    });
  let element: HTMLElement;
  /** The observers of the settings tab, which the tests tell its width. */
  let tabObservers: Map<Element, ResizeObserverCallback>;

  const resizeTab = async (width: number) => {
    for (const [target, callback] of tabObservers) {
      const entry = { target, contentRect: { width } } as ResizeObserverEntry;
      callback([entry], {} as ResizeObserver);
    }
    await settled();
  };

  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    tabObservers = new Map();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private target?: Element;
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(target: Element): void {
          if (target.tagName !== 'APP-SETTINGS-PAGE') return;
          this.target = target;
          tabObservers.set(target, this.callback);
        }
        unobserve(): void {}
        disconnect(): void {
          if (this.target) tabObservers.delete(this.target);
        }
      },
    );
    localStorage.clear();
    document.documentElement.className = '';
    TestBed.configureTestingModule({ providers: appConfig.providers });
    setWidth(1280);
  });

  async function render(): Promise<void> {
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    element = fixture.nativeElement;
  }

  const settled = async () => {
    await appImportsSettled();
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const button = () =>
    element.querySelector<HTMLButtonElement>('hx-activity-bar button[aria-label=Settings]')!;
  const view = () => element.querySelector('hx-settings-view');
  const openSettings = async () => {
    button().click();
    await settled();
    await vi.waitFor(() => expect(view()).not.toBeNull());
  };
  const item = (id: string) =>
    TestBed.inject(HxSettingsRegistry)
      .groups()
      .flatMap((group) => group.pages)
      .flatMap((page) => page.sections())
      .flatMap((section) => section.items)
      .find((one) => one.id === id) as HxSettingItem & {
      get(): unknown;
      set(value: unknown): void;
    };

  it('open in a tab from the activity bar, with the pages of the theme and the grid', async () => {
    await render();

    await openSettings();

    const tab = element.querySelector('cx-document-tabs [role=tab]')!;
    expect(tab.textContent?.trim()).toBe('Settings');
    expect(view()!.textContent).toContain('Appearance');
    expect(view()!.textContent).toContain('Editor');
    expect(view()!.textContent).toContain('Theme');
  });

  it('are a command of the list that the palette and the native menu read', async () => {
    await render();

    const command = TestBed.inject(MenuCommands)
      .commands()
      .find(({ id }) => id === 'settings')!;

    expect(command).toMatchObject({ label: 'Settings', shortcut: 'Mod+,' });
  });

  it('change the theme of the toolbar menu, at once and for the next start', async () => {
    await render();
    await openSettings();

    item('theme').set('dark');
    await settled();

    expect(TestBed.inject(Theme).choice()).toBe('dark');
    expect(item('theme').get()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(element.querySelector('app-theme-menu button')!.getAttribute('aria-label')).toBe(
      'Theme: Dark theme',
    );
  });

  it('change the grid that all diagrams share, and keep it', async () => {
    await render();
    await openSettings();
    const grid = TestBed.inject(GridPreference);

    item('grid-shown').set(false);
    item('grid-size').set('wide');

    expect([grid.shown(), grid.size()]).toEqual([false, 'wide']);
    expect([item('grid-shown').get(), item('grid-size').get()]).toEqual([false, 'wide']);
    expect(localStorage.getItem(GRID_SIZE_STORAGE_KEY)).toBe('wide');
  });

  it('switch snapping to the grid, off at first, and keep it', async () => {
    await render();
    await openSettings();
    const grid = TestBed.inject(GridPreference);
    expect(item('grid-snap').get()).toBe(false);

    item('grid-snap').set(true);

    expect([grid.snap(), item('grid-snap').get()]).toEqual([true, true]);
    expect(localStorage.getItem(GRID_SNAP_STORAGE_KEY)).toBe('on');
  });

  it('mark no document in the sidebar while they are shown', async () => {
    await render();
    const registry = TestBed.inject(DocumentRegistry);
    const module = await classDiagramEditor.load();
    registry.openLoaded(module, { model: module.kind.create('One'), name: 'One' });
    await settled();
    const open = () => element.querySelector('[data-open-document]')!;
    expect(open().getAttribute('aria-current')).toBe('true');

    await openSettings();

    expect(open().getAttribute('aria-current')).toBeNull();
  });

  it('show the list of pages or one page in a narrow tab of a wide window, with a way back', async () => {
    await render();
    await openSettings();
    const back = () => element.querySelector<HTMLButtonElement>('app-settings-page [data-back]');
    expect(back()).toBeNull();

    await resizeTab(332);
    back()!.click();
    await settled();

    expect(back()).toBeNull();
    expect(view()!.classList).toContain('hx-settings-view-narrow');
    expect(view()!.querySelector('hx-grouped-list')).not.toBeNull();

    await resizeTab(800);

    expect(view()!.classList).not.toContain('hx-settings-view-narrow');
    expect(view()!.textContent).toContain('Theme');
  });
});
