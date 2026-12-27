import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  classDiagramEditor,
  DocumentFiles,
  DocumentRegistry,
  EDITOR_KINDS,
  HOST,
  NewDocuments,
} from '@gravionlabs/cartouche-editor';
import { MemoryHost } from '@gravionlabs/cartouche-editor/testing';
import { App } from './app';
import { appConfig } from './app.config';
import type { CommandPalette } from './command-palette';
import { COMMAND_PALETTE } from './command-palette-loader';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const FILE = 'orders.uml.yaml';
const CONTENT = 'kind: class-diagram\nversion: 1\nname: Orders\nclasses: []\n';

describe('the command palette', () => {
  let host: MemoryHost;
  let fixture: ComponentFixture<App>;
  let element: HTMLElement;

  async function setUp(load?: () => Promise<typeof CommandPalette>): Promise<void> {
    localStorage.clear();
    host = new MemoryHost({ files: { [FILE]: CONTENT } });
    TestBed.configureTestingModule({ providers: appConfig.providers });
    TestBed.overrideProvider(HOST, { useValue: host });
    // Opening a file asks every kind, and the tests of this app cannot load those of `er`.
    TestBed.overrideProvider(EDITOR_KINDS, { useValue: [classDiagramEditor] });
    if (load) TestBed.overrideProvider(COMMAND_PALETTE, { useValue: load });
    fixture = TestBed.createComponent(App);
    element = fixture.nativeElement;
    // Attached, so that the keys reach the document and the focus moves.
    document.body.append(element);
    await TestBed.inject(Router).navigateByUrl('/');
    await settle();
  }
  afterEach(() => element.remove());

  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await TestBed.inject(ApplicationRef).whenStable();
  };
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(event);
    await settle();
    return event;
  };
  const palette = () => document.querySelector<HTMLElement>('hx-quick-pick.hx-command-palette');
  const field = () => palette()!.querySelector('input')!;
  const options = () => [...palette()!.querySelectorAll<HTMLElement>('[role=option]')];
  const labelOf = (option: HTMLElement) =>
    option.querySelector('.hx-quick-pick-label')!.textContent!.trim();
  const labels = () => options().map(labelOf);
  const option = (label: string) => options().find((one) => labelOf(one) === label)!;
  const openPalette = async () => {
    await press('k', { ctrlKey: true });
    await shown();
  };
  /** jsdom does no layout, so the dialog finds nothing to focus; a browser focuses the field. */
  const shown = async () => {
    await vi.waitFor(async () => {
      await settle();
      expect(palette()).not.toBeNull();
    });
    field().focus();
    await settle();
  };
  const choose = async (label: string) => {
    option(label).click();
    await settle();
  };
  const closed = () =>
    vi.waitFor(async () => {
      await settle();
      expect(palette()).toBeNull();
    });
  const enabledInMenu = () =>
    host.commands.filter(({ enabled }) => enabled !== false).map(({ label }) => label);
  const paletteButton = () => element.querySelector<HTMLButtonElement>('hx-palette-button button')!;

  const createDiagrams = async (count: number) => {
    for (let i = 0; i < count; i++) await TestBed.inject(NewDocuments).create(classDiagramEditor);
    await settle();
  };

  it('lists the toggles of the frame, but not the command that opens it', async () => {
    await setUp();
    await openPalette();

    expect(labels()).toContain('Toggle Sidebar');
    expect(labels()).not.toContain('Command Palette');
    expect(enabledInMenu()).toContain('Command Palette');
  });

  it('has its button below the activity bar, which opens it', async () => {
    await setUp();

    expect(paletteButton().getAttribute('aria-label')).toBe('Command palette');
    expect(paletteButton().getAttribute('aria-keyshortcuts')).toBe('Control+K');
    expect(palette()).toBeNull();
    paletteButton().click();
    await vi.waitFor(async () => {
      await settle();
      expect(palette()).not.toBeNull();
    });
  });

  it('lists what the native menu can do, with the recent files and the tabs', async () => {
    await setUp();
    host.pickNext(FILE);
    await TestBed.inject(DocumentFiles).open();
    await createDiagrams(1);

    await openPalette();

    const listed = enabledInMenu().filter((label) => label !== 'Command Palette');
    expect([...labels()].sort()).toEqual(listed.sort());
    expect(labels()).toEqual(
      expect.arrayContaining([FILE, 'Show Previous Tab', 'Show Next Tab', 'Close Tab', 'Save']),
    );
    // Nothing to undo, nothing selected.
    expect(labels()).not.toContain('Undo');
    expect(labels()).not.toContain('Zoom to Selection');
    const keys = (label: string) =>
      option(label).querySelector('.hx-quick-pick-keys')?.textContent?.replaceAll(/\s/g, '') ?? '';
    expect(keys('Save')).toBe('Ctrl+S');
    expect(keys('Zoom In')).toBe('Plus');
    expect(keys('Keyboard Shortcuts')).toBe('?');
    expect(keys(FILE)).toBe('');
  });

  it('runs a command as the menu does, and the palette closes', async () => {
    await setUp();
    await createDiagrams(2);
    const registry = TestBed.inject(DocumentRegistry);
    const [first, second] = registry.documents();
    expect(registry.activeId()).toBe(second!.id);

    await openPalette();
    await choose('Show Next Tab');

    await closed();
    expect(registry.activeId()).toBe(first!.id);

    await openPalette();
    await choose('Keyboard Shortcuts');

    await closed();
    expect(element.querySelector<HTMLDialogElement>('cx-shortcuts-dialog dialog')!.open).toBe(true);
  });

  it('keeps the commands of the native menu from acting behind it', async () => {
    await setUp();
    await createDiagrams(2);
    const registry = TestBed.inject(DocumentRegistry);
    const active = registry.activeId();
    const nextTab = () => host.commands.find(({ id }) => id === 'tab-next')!.run();

    await openPalette();
    nextTab();
    await settle();

    expect(registry.activeId()).toBe(active);
    expect(palette()).not.toBeNull();
    await press('Escape');
    await closed();
    nextTab();
    expect(registry.activeId()).not.toBe(active);
  });

  it('runs a command with Enter and opens a recent file', async () => {
    await setUp();
    host.pickNext(FILE);
    await TestBed.inject(DocumentFiles).open();
    await settle();
    const registry = TestBed.inject(DocumentRegistry);
    registry.close(registry.activeId()!);
    await settle();

    await openPalette();
    field().value = 'orders';
    field().dispatchEvent(new Event('input'));
    await settle();
    await press('Enter');

    await closed();
    expect(registry.active()?.store.file()?.name).toBe(FILE);
  });

  it('gives the focus back when it closes without a command', async () => {
    await setUp();
    await createDiagrams(1);
    const name = element.querySelector<HTMLInputElement>('cx-diagram-details input')!;
    name.focus();

    await openPalette();
    await press('Escape');

    await closed();
    expect(document.activeElement).toBe(name);
  });

  it('acts on the field the user was in: its undo, not that of the palette', async () => {
    await setUp();
    await createDiagrams(1);
    const name = element.querySelector<HTMLInputElement>('cx-diagram-details input')!;
    const undone: Element[] = [];
    // jsdom has no `execCommand`.
    document.execCommand = vi.fn<Document['execCommand']>(
      () => !!undone.push(document.activeElement!),
    );

    name.focus();
    await openPalette();
    await choose('Undo');

    await closed();
    expect(undone).toEqual([name]);
    expect(document.activeElement).toBe(name);
  });

  it('offers no Undo for the field of the palette itself', async () => {
    await setUp();
    await createDiagrams(1);
    paletteButton().focus();

    await openPalette();

    expect(labels()).not.toContain('Undo');
    await press('Escape');
    await closed();
    // And again after it was closed.
    await openPalette();
    expect(labels()).not.toContain('Undo');
  });

  it('takes its keys over in a field, but not while a dialog is open', async () => {
    await setUp();
    await createDiagrams(1);
    element.querySelector<HTMLInputElement>('cx-diagram-details input')!.focus();
    await openPalette();
    // Once more while it is open: the keys are taken from the browser, and nothing happens.
    expect((await press('k', { ctrlKey: true })).defaultPrevented).toBe(true);
    expect(document.querySelectorAll('hx-quick-pick.hx-command-palette')).toHaveLength(1);
    await press('Escape');
    await closed();

    element.querySelector<HTMLInputElement>('cx-diagram-details input')!.blur();
    await press('?');
    expect(element.querySelector<HTMLDialogElement>('cx-shortcuts-dialog dialog')!.open).toBe(true);
    await press('k', { ctrlKey: true });

    expect(palette()).toBeNull();
  });

  it('says that it could not be loaded, and opens when tried again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { CommandPalette } = await import('./command-palette');
    const load = vi
      .fn<() => Promise<typeof CommandPalette>>(async () => CommandPalette)
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'));
    await setUp(load);
    expect(load).not.toHaveBeenCalled();

    await press('k', { ctrlKey: true });
    const alert = element.querySelector('cx-lazy [role=alert]');
    expect(alert?.textContent).toContain('The command palette could not be loaded.');
    element.querySelector<HTMLButtonElement>('cx-lazy [data-retry]')!.click();

    await vi.waitFor(async () => {
      await settle();
      expect(palette()).not.toBeNull();
    });
    log.mockRestore();
  });
});
