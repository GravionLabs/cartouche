import { onTestFinished } from 'vitest';
import { ApplicationRef, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  CanvasControls,
  classDiagramEditor,
  type DiagramEditorKind,
  DocumentFiles,
  DocumentRegistry,
  EDITOR_KINDS,
  FileWatch,
  HOST,
  HostError,
  MenuCommands,
  NewDocuments,
  RecentFiles,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';
import { MemoryHost } from '@gravionlabs/cartouche-editor/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { APP_VERSION } from './host/app-version';
import { BrowserHost } from './host/browser-host';
import { QuestionDialog } from './host/question-dialog';
import { QUESTION_DIALOG } from './host/question-dialog-loader';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    TestBed.configureTestingModule({ providers: appConfig.providers });
  });

  const setWidth = (width: number) =>
    Object.defineProperty(window, 'innerWidth', {
      value: width,
      configurable: true,
      writable: true,
    });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it('shows the frame with the icon', async () => {
    const element = await render();

    expect(element.querySelector('hx-app-shell hx-app-toolbar')).not.toBeNull();
    expect(element.querySelector('img.logo')?.getAttribute('src')).toBe('icon.svg');
  });

  it('docks the inspector in the right panel, which its rail opens and closes', async () => {
    setWidth(1280);
    const element = await render();
    const settled = () => TestBed.inject(ApplicationRef).whenStable();
    const panel = () => element.querySelector<HTMLElement>('.hx-app-shell-panel')!;
    const rail = () => element.querySelector<HTMLButtonElement>('[slot=activity-end] button')!;

    expect(panel().querySelector('aside[aria-label=Inspector] cx-inspector-panel')).not.toBeNull();
    expect(panel().textContent).toContain('Nothing is selected.');
    expect(panel().hidden).toBe(false);

    rail().click();
    await settled();
    expect(panel().hidden).toBe(true);
    expect(rail().getAttribute('aria-pressed')).toBe('false');
    expect(localStorage.getItem('cartouche.inspector-open')).toBe('0');

    rail().click();
    await settled();
    expect(panel().hidden).toBe(false);
  });

  it('has one of inspector and source in the right panel, and keeps unapplied text', async () => {
    const before = window.innerWidth;
    setWidth(1280);
    const fixture = TestBed.createComponent(App);
    const element: HTMLElement = fixture.nativeElement;
    document.body.append(element);
    const settled = () => fixture.whenStable();
    await settled();
    const rail = (name: string) =>
      element.querySelector<HTMLButtonElement>(`[slot=activity-end] button[aria-label=${name}]`)!;
    const inspector = () => element.querySelector<HTMLElement>('cx-inspector-panel')!;
    const source = () => element.querySelector<HTMLElement>('cx-docked-source-panel');
    const aside = () => element.querySelector('aside.right-panel')!.getAttribute('aria-label');
    const pressed = () =>
      ['Inspector', 'Source'].map((name) => rail(name).getAttribute('aria-pressed'));

    expect(pressed()).toEqual(['true', 'false']);
    expect(source()).toBeNull();
    expect(element.querySelector('.source-toggle')).toBeNull();

    rail('Source').click();
    await settled();
    expect(pressed()).toEqual(['false', 'true']);
    expect(aside()).toBe('Source');
    expect(source()!.hasAttribute('inert')).toBe(false);
    expect(inspector().hasAttribute('inert')).toBe(true);

    const shown = source();
    rail('Inspector').click();
    await settled();
    expect(pressed()).toEqual(['true', 'false']);
    expect(source()).toBe(shown);
    expect(source()!.hasAttribute('inert')).toBe(true);
    expect(source()!.classList).toContain('behind');

    rail('Inspector').click();
    await settled();
    expect(pressed()).toEqual(['false', 'false']);
    expect(element.querySelector<HTMLElement>('.hx-app-shell-panel')!.hidden).toBe(true);
    element.remove();
    setWidth(before);
    fixture.destroy();
  });

  it('has neither panel nor rail in a narrow window', async () => {
    const before = window.innerWidth;
    setWidth(700);
    const element = await render();

    expect(element.querySelector('cx-inspector-panel, [slot=activity-end]')).toBeNull();
    setWidth(before);
  });

  it('has the palette, the sidebar and the inspector among the commands of the editor', async () => {
    const before = window.innerWidth;
    setWidth(1280);
    const fixture = TestBed.createComponent(App);
    const element: HTMLElement = fixture.nativeElement;
    await TestBed.inject(Router).navigateByUrl('/');
    const commands = TestBed.inject(MenuCommands);
    const settled = () => fixture.whenStable();
    await vi.waitFor(async () => {
      await settled();
      expect(commands.commands().map(({ id }) => id)).toContain('toggle-inspector');
    });
    const command = (id: string) => commands.commands().find((one) => one.id === id)!;
    const run = async (id: string) => {
      // Each its own press.
      command(id).run();
      await settled();
    };
    const sidebar = () => element.querySelector<HTMLElement>('.hx-app-shell-sidebar')!;
    const panel = () => element.querySelector<HTMLElement>('.hx-app-shell-panel')!;

    expect(command('toggle-sidebar').label).toBe('Toggle Sidebar');
    await run('toggle-sidebar');
    expect(sidebar().hidden).toBe(true);
    expect(localStorage.getItem('cartouche.sidebar-open')).toBe('0');

    expect(command('toggle-inspector').label).toBe('Toggle Inspector');
    await run('toggle-inspector');
    expect(panel().hidden).toBe(true);
    expect(localStorage.getItem('cartouche.inspector-open')).toBe('0');

    expect(command('toggle-source').label).toBe('Toggle Source');
    await run('toggle-source');
    expect(panel().hidden).toBe(false);
    expect(localStorage.getItem('cartouche.source-open')).toBe('1');
    await run('toggle-source');
    expect(panel().hidden).toBe(true);

    // A narrow window has no rail, and without a document no source.
    setWidth(720);
    window.dispatchEvent(new Event('resize'));
    await settled();
    expect(command('toggle-inspector').enabled).toBe(false);
    expect(command('toggle-source').enabled).toBe(false);
    // Last: the palette it opens is a modal, behind which no command acts.
    expect(command('palette')).toMatchObject({ label: 'Command Palette', shortcut: 'Mod+K' });
    const asked = commands.paletteAsked();
    await run('palette');
    expect(commands.paletteAsked()).toBe(asked + 1);
    setWidth(before);
    fixture.destroy();
  });

  it('gives the header room for its controls', async () => {
    const element = await render();
    // Attached, so that the component's styles apply. jsdom does no layout.
    document.body.append(element);

    expect(getComputedStyle(element.querySelector('hx-app-toolbar')!).height).toBe('52px');
    element.remove();
  });

  const themeButton = (element: HTMLElement) =>
    element.querySelector<HTMLButtonElement>('app-theme-menu > button')!;
  const items = (element: HTMLElement) => [
    ...element.querySelectorAll<HTMLButtonElement>('app-theme-menu [role=menuitemradio]'),
  ];
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  const press = (key: string) =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );

  async function openThemes(element: HTMLElement): Promise<void> {
    themeButton(element).click();
    await settle();
  }

  it('offers the four themes and applies and remembers the chosen one', async () => {
    const element = await render();
    document.body.append(element);
    const choose = async (label: string) => {
      await openThemes(element);
      items(element)
        .find((item) => item.textContent?.trim() === label)!
        .click();
      await settle();
    };
    const classes = () => [...document.documentElement.classList];

    expect(themeButton(element).textContent?.trim()).toBe('System theme');
    await openThemes(element);
    expect(items(element).map((item) => item.textContent?.trim())).toEqual([
      'System theme',
      'Light theme',
      'Dark theme',
      'High contrast',
    ]);
    themeButton(element).click();
    await choose('High contrast');
    expect(classes()).toEqual(['app-dark', 'app-high-contrast']);
    expect(localStorage.getItem('cartouche-theme')).toBe('high-contrast');
    expect(themeButton(element).textContent?.trim()).toBe('High contrast');
    expect(themeButton(element).getAttribute('aria-label')).toBe('Theme: High contrast');
    expect(element.querySelector('[role=menu]')).toBeNull();
    expect(document.activeElement).toBe(themeButton(element));
    await choose('Dark theme');
    expect(classes()).toEqual(['app-dark']);
    await choose('Light theme');
    expect(classes()).toEqual([]);
    element.remove();
  });

  it('moves in the theme menu with the keyboard and closes it with Escape', async () => {
    const element = await render();
    document.body.append(element);
    await openThemes(element);
    const focused = () => document.activeElement?.textContent?.trim();

    await vi.waitFor(() => expect(focused()).toBe('System theme'));
    press('ArrowDown');
    expect(focused()).toBe('Light theme');
    press('End');
    expect(focused()).toBe('High contrast');
    press('ArrowDown');
    expect(focused()).toBe('System theme');
    press('ArrowUp');
    expect(focused()).toBe('High contrast');
    press('Home');
    expect(focused()).toBe('System theme');
    press('Escape');
    await settle();

    expect(element.querySelector('[role=menu]')).toBeNull();
    expect(document.activeElement).toBe(themeButton(element));
    expect(localStorage.getItem('cartouche-theme')).toBeNull();
    element.remove();
  });

  it('loads the dialog with the first question, and answers it', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('dialog')).toBeNull();

    const answer = TestBed.inject(BrowserHost).confirm({
      title: 'Sure?',
      message: 'Really?',
      answers: [{ id: 'yes', label: 'Yes' }],
    });

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(element.querySelector('dialog')?.open).toBe(true);
    });
    element.querySelector<HTMLButtonElement>('dialog button')!.click();
    await expect(answer).resolves.toBe('yes');
  });

  it('says over the shell that the question could not be shown, and shows it when tried again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi
      .fn<() => Promise<typeof QuestionDialog>>(async () => QuestionDialog)
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'));
    TestBed.overrideProvider(QUESTION_DIALOG, { useValue: load });
    const fixture = TestBed.createComponent(App);
    const element: HTMLElement = fixture.nativeElement;
    // Attached, so that the component's styles apply.
    document.body.append(element);
    await fixture.whenStable();

    const answer = TestBed.inject(BrowserHost).confirm({
      title: 'Sure?',
      message: 'Really?',
      answers: [{ id: 'yes', label: 'Yes' }],
    });
    await fixture.whenStable();

    const alert = element.querySelector('cx-lazy [role=alert]');
    expect(alert?.textContent).toContain('The question could not be shown.');
    // In the flow it would be below the shell, which fills the window. jsdom does no layout.
    expect(getComputedStyle(alert!.parentElement!).position).toBe('fixed');
    expect(element.querySelector('dialog')).toBeNull();

    element.querySelector<HTMLButtonElement>('cx-lazy [data-retry]')!.click();
    await fixture.whenStable();

    expect(load).toHaveBeenCalledTimes(2);
    expect(element.querySelector('cx-lazy [role=alert]')).toBeNull();
    expect(element.querySelector('dialog')?.open).toBe(true);
    element.querySelector<HTMLButtonElement>('dialog button')!.click();
    await expect(answer).resolves.toBe('yes');
    element.remove();
    log.mockRestore();
  });

  it('shows the remembered choice', async () => {
    localStorage.setItem('cartouche-theme', 'dark');
    const element = await render();

    expect(themeButton(element).textContent?.trim()).toBe('Dark theme');
  });

  it('offers New, Open, Export and the theme in the header without a document', async () => {
    const element = await render();

    const buttons = [...element.querySelectorAll<HTMLButtonElement>('hx-app-toolbar button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'New…',
      'Open…',
      'Export',
      'System theme',
    ]);
    expect(buttons[2]!.disabled).toBe(true);
  });

  async function withDocument(editor: DiagramEditorKind) {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    await TestBed.inject(NewDocuments).create(editor);
    const element: HTMLElement = fixture.nativeElement;
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(element.querySelector('hx-app-toolbar cx-export-menu')).not.toBeNull();
    });
    return element;
  }

  const bar = (element: HTMLElement) =>
    [...element.querySelectorAll('hx-app-toolbar button')].map((button) =>
      button.textContent?.trim(),
    );

  it('orders the bar of a class diagram, without a walkthrough', async () => {
    const element = await withDocument(classDiagramEditor);

    expect(bar(element)).toEqual(['New…', 'Open…', 'Save', 'Save as…', 'Export', 'System theme']);
  });

  it('adds Walkthrough to the bar of a sequence diagram', async () => {
    const element = await withDocument(sequenceEditor);

    expect(bar(element).slice(-2)).toEqual(['System theme', 'Walkthrough']);
  });

  it('has Source at the end of the bar in a narrow window, which has no rail', async () => {
    const before = window.innerWidth;
    setWidth(700);

    const element = await withDocument(sequenceEditor);

    expect(bar(element).slice(-3)).toEqual(['System theme', 'Walkthrough', 'Source']);
    setWidth(before);
  });

  it('names the document shown in the title of the page', async () => {
    await render();
    const registry = TestBed.inject(DocumentRegistry);
    expect(document.title).toBe('Cartouche');

    const first = await TestBed.inject(DocumentRegistry).create(classDiagramEditor);
    await settle();
    expect(document.title).toBe('Untitled — Cartouche');

    first.store.apply((model) => ({ ...(model as object) }));
    await settle();
    expect(document.title).toBe('• Untitled — Cartouche');

    first.store.markSaved(first.store.model());
    const second = await registry.create(classDiagramEditor);
    await settle();
    expect(document.title).toBe('Untitled 2 — Cartouche');
    registry.activate(first.id);
    await settle();
    expect(document.title).toBe('Untitled — Cartouche');

    registry.close(first.id);
    registry.close(second.id);
    await settle();
    expect(document.title).toBe('Cartouche');
  });

  describe('status bar', () => {
    const zoomItem = (element: HTMLElement) => element.querySelector('hx-status-zoom');
    const level = (element: HTMLElement) =>
      element.querySelector<HTMLButtonElement>('.hx-status-zoom-level')!;
    const control = (element: HTMLElement, name: string) =>
      element.querySelector<HTMLButtonElement>(`hx-status-zoom [aria-label="${name}"]`)!;

    it('has neither a zoom nor a version without a document, in the browser', async () => {
      const element = await render();

      expect(element.querySelector('hx-app-shell > hx-status-bar')).not.toBeNull();
      expect(zoomItem(element)).toBeNull();
      expect(element.querySelector('hx-status-version')).toBeNull();
    });

    it('shows the zoom of the diagram, sets it and resets it', async () => {
      const element = await withDocument(classDiagramEditor);
      // The canvas is drawn by the page of the start route.
      await TestBed.inject(Router).navigateByUrl('/');
      const canvas = () =>
        TestBed.inject(DocumentRegistry).active()!.injector.get(CanvasControls).canvas()!;
      await vi.waitFor(async () => {
        await settle();
        expect(zoomItem(element)).not.toBeNull();
      });
      const shows = (text: string) =>
        vi.waitFor(async () => {
          await settle();
          expect(level(element).textContent?.trim()).toBe(text);
        });

      canvas().setScale(0.5);
      await shows('50%');
      control(element, 'Zoom in').click();
      await shows('60%');
      level(element).click();
      await shows('100%');
      expect(canvas().scale()).toBe(1);

      // Reads 100 % already, but is not quite there.
      canvas().setScale(0.996);
      await vi.waitFor(() => expect(canvas().scale()).toBe(0.996));
      await settle();
      level(element).click();
      await vi.waitFor(() => expect(canvas().scale()).toBe(1));

      canvas().setScale(0.05);
      await shows('5%');
      expect(control(element, 'Zoom out').disabled).toBe(true);
      canvas().setScale(2);
      await shows('200%');
      expect(control(element, 'Zoom in').disabled).toBe(true);

      TestBed.inject(DocumentRegistry).close(TestBed.inject(DocumentRegistry).activeId()!);
      await vi.waitFor(async () => {
        await settle();
        expect(zoomItem(element)).toBeNull();
      });
    });

    it('shows the version of a host that has one', async () => {
      const host = new MemoryHost();
      host.provideExtension(APP_VERSION, Promise.resolve('1.2.3'));
      TestBed.overrideProvider(HOST, { useValue: host });
      const element = await render();

      await vi.waitFor(async () => {
        await settle();
        expect(element.querySelector('hx-status-version')?.textContent).toContain('1.2.3');
      });
    });
  });

  it('shows the banner for an error nobody handled', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const element = await render();

    TestBed.inject(ErrorHandler).handleError(new Error('Broken.'));
    await TestBed.inject(ApplicationRef).whenStable();

    expect(element.querySelector('cx-error-banner [role=alert]')?.textContent).toContain('Broken.');
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  describe('activity bar and sidebar', () => {
    const windowWidth = window.innerWidth;
    afterEach(() => {
      resize(windowWidth);
      vi.restoreAllMocks();
    });

    function resize(width: number): void {
      setWidth(width);
      window.dispatchEvent(new Event('resize'));
    }

    const toggle = (element: HTMLElement) =>
      element.querySelector<HTMLButtonElement>('hx-activity-bar button')!;
    const sidebar = (element: HTMLElement) =>
      element.querySelector<HTMLElement>('.hx-app-shell-sidebar')!;
    const splitter = (element: HTMLElement) =>
      element.querySelector<HTMLElement>('.hx-app-shell-sidebar + hx-splitter');
    const key = (target: HTMLElement, name: string) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

    async function click(button: HTMLElement): Promise<void> {
      button.click();
      await settle();
    }

    it('opens and closes the sidebar with the activity bar, and remembers it', async () => {
      const element = await render();

      expect(toggle(element).getAttribute('aria-label')).toBe('Diagrams');
      expect(toggle(element).getAttribute('aria-pressed')).toBe('true');
      expect(sidebar(element).hidden).toBe(false);
      await click(toggle(element));
      expect(toggle(element).getAttribute('aria-pressed')).toBe('false');
      expect(sidebar(element).hidden).toBe(true);
      expect(splitter(element)).toBeNull();
      expect(localStorage.getItem('cartouche.sidebar-open')).toBe('0');
      await click(toggle(element));
      expect(sidebar(element).hidden).toBe(false);
      expect(localStorage.getItem('cartouche.sidebar-open')).toBe('1');
    });

    it('resizes the sidebar with the keys of the splitter, and remembers the width', async () => {
      const element = await render();

      expect(sidebar(element).style.width).toBe('260px');
      key(splitter(element)!, 'ArrowRight');
      await settle();
      expect(sidebar(element).style.width).toBe('276px');
      expect(localStorage.getItem('cartouche.sidebar-width')).toBe('276');
      key(splitter(element)!, 'End');
      await settle();
      expect(sidebar(element).style.width).toBe('480px');
      key(splitter(element)!, 'Home');
      await settle();
      expect(sidebar(element).style.width).toBe('160px');
      expect(localStorage.getItem('cartouche.sidebar-width')).toBe('160');
    });

    it('starts with the remembered width and state', async () => {
      localStorage.setItem('cartouche.sidebar-width', '300');
      localStorage.setItem('cartouche.sidebar-open', '0');
      const element = await render();

      expect(sidebar(element).hidden).toBe(true);
      await click(toggle(element));
      expect(sidebar(element).style.width).toBe('300px');
    });

    it('falls back to the defaults when storage is blocked', async () => {
      localStorage.setItem('cartouche.sidebar-width', '300');
      localStorage.setItem('cartouche.sidebar-open', '0');
      const blocked = () => {
        throw new DOMException('blocked', 'SecurityError');
      };
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
      const element = await render();

      expect(sidebar(element).hidden).toBe(false);
      expect(sidebar(element).style.width).toBe('260px');
      key(splitter(element)!, 'ArrowRight');
      await settle();
      expect(sidebar(element).style.width).toBe('276px');
      await click(toggle(element));
      expect(sidebar(element).hidden).toBe(true);
    });

    it('starts closed below 800 px, and keeps the docked state as it was', async () => {
      resize(799);
      localStorage.setItem('cartouche.sidebar-open', '1');
      const element = await render();

      expect(sidebar(element).hidden).toBe(true);
      await click(toggle(element));
      expect(sidebar(element).hidden).toBe(false);
      await click(toggle(element));
      expect(localStorage.getItem('cartouche.sidebar-open')).toBe('1');
      resize(800);
      await settle();
      expect(sidebar(element).hidden).toBe(false);
      resize(320);
      await settle();
      expect(sidebar(element).hidden).toBe(true);
    });

    it('is no wider than a narrow window has room for', async () => {
      localStorage.setItem('cartouche.sidebar-width', '480');
      resize(320);
      const element = await render();
      await click(toggle(element));

      expect(sidebar(element).style.width).toBe('256px');
      expect(localStorage.getItem('cartouche.sidebar-width')).toBe('480');
    });

    const openButtons = (element: HTMLElement) => [
      ...element.querySelectorAll<HTMLButtonElement>('[data-open-document]'),
    ];

    async function openTwo(): Promise<void> {
      const registry = TestBed.inject(DocumentRegistry);
      const module = await classDiagramEditor.load();
      registry.openLoaded(module, { model: module.kind.create('One'), name: 'One' });
      registry.openLoaded(module, {
        model: module.kind.create('Two'),
        name: 'Two',
        unsaved: true,
      });
      await settle();
    }

    it('lists the open documents with their unsaved changes, and activates the chosen', async () => {
      const element = await render();
      expect(element.querySelector('app-diagrams-view')?.textContent).toContain(
        'No open diagrams.',
      );
      await openTwo();
      const registry = TestBed.inject(DocumentRegistry);

      const [one, two] = openButtons(element);
      expect(one!.textContent?.trim()).toBe('One');
      expect(two!.textContent).toContain('(unsaved changes)');
      expect(one!.querySelector('.dot')).toBeNull();
      expect(two!.querySelector('.dot')).not.toBeNull();
      expect(two!.getAttribute('aria-current')).toBe('true');
      await click(one!);
      expect(registry.active()?.store.name()).toBe('One');
      expect(one!.getAttribute('aria-current')).toBe('true');
      expect(two!.getAttribute('aria-current')).toBeNull();
      expect(sidebar(element).hidden).toBe(false);

      registry.close(registry.activeId()!);
      await settle();
      expect(openButtons(element)).toHaveLength(1);
    });

    it('closes the sidebar over a narrow editor when a document is chosen', async () => {
      resize(600);
      const element = await render();
      document.body.append(element);
      await openTwo();
      await click(toggle(element));

      await click(openButtons(element)[0]!);

      expect(TestBed.inject(DocumentRegistry).active()?.store.name()).toBe('One');
      expect(sidebar(element).hidden).toBe(true);
      expect(document.activeElement).toBe(toggle(element));
      element.remove();
    });

    it('leaves the recent section out for a host without recent files', async () => {
      const element = await render();

      expect(element.querySelector('#app-recent-files')).toBeNull();
    });

    it('lists the recent files of a host that has them, and opens the chosen one', async () => {
      const host = new MemoryHost();
      TestBed.overrideProvider(HOST, { useValue: host });
      // A file is read with all kinds; the test build resolves only what the web app depends on.
      TestBed.overrideProvider(EDITOR_KINDS, { useValue: [classDiagramEditor] });
      const element = await render();
      const view = () => element.querySelector('app-diagrams-view')!;
      expect(view().textContent).toContain('No recent files.');

      const module = await classDiagramEditor.load();
      host.writeFile('orders.uml.yaml', module.kind.serialize(module.kind.create('Orders')));
      host.pickNext('orders.uml.yaml');
      await TestBed.inject(DocumentFiles).open();
      await TestBed.inject(RecentFiles).refresh();
      await settle();
      const registry = TestBed.inject(DocumentRegistry);
      registry.close(registry.activeId()!);
      await settle();

      const recent = () => view().querySelector<HTMLButtonElement>('[data-recent-file]');
      expect(recent()?.textContent?.trim()).toBe('orders.uml.yaml');
      recent()!.click();
      await vi.waitFor(() => expect(registry.active()?.store.name()).toBe('orders.uml.yaml'));
    });
  });

  it('has no explorer and no Open Folder, also in a browser with showDirectoryPicker', async () => {
    onTestFinished(() => void vi.unstubAllGlobals());
    for (const name of ['showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker']) {
      vi.stubGlobal(name, vi.fn());
    }
    const element = await render();
    await TestBed.inject(Router).navigateByUrl('/');
    await vi.waitFor(() => expect(element.querySelector('cx-shell .empty')).not.toBeNull());

    expect(element.querySelector('hx-activity-bar button[aria-label="Diagrams"]')).not.toBeNull();
    expect(element.querySelector('hx-activity-bar button[aria-label="Explorer"]')).toBeNull();
    expect(element.querySelector('[data-open-folder], app-explorer-view')).toBeNull();
    const commands = TestBed.inject(MenuCommands).commands();
    expect(commands.map(({ id }) => id)).toContain('open');
    expect(commands.map(({ id }) => id)).not.toContain('open-folder');
  });

  describe('explorer', () => {
    const model = (name: string) => `kind: class-diagram\nversion: 1\nname: ${name}\nclasses: []\n`;
    const files = {
      'shop/orders.uml.yaml': model('Orders'),
      'shop/stock.uml.yaml': model('Stock'),
      'shop/sales/invoices.uml.yaml': model('Invoices'),
    };
    const windowWidth = window.innerWidth;
    let host: MemoryHost;
    let element: HTMLElement;

    beforeEach(() => setWidth(1280));

    afterEach(() => {
      element?.remove();
      setWidth(windowWidth);
      vi.restoreAllMocks();
    });

    function configure(options: ConstructorParameters<typeof MemoryHost>[0] = {}): void {
      host = new MemoryHost(options);
      TestBed.overrideProvider(HOST, { useValue: host });
      // Opening a file asks every kind, and the tests of this app cannot load those of `er`.
      TestBed.overrideProvider(EDITOR_KINDS, { useValue: [classDiagramEditor] });
    }

    async function start(): Promise<void> {
      element = await render();
      document.body.append(element);
      await TestBed.inject(Router).navigateByUrl('/');
    }

    const settled = () => TestBed.inject(ApplicationRef).whenStable();
    async function until(check: () => void): Promise<void> {
      await vi.waitFor(async () => {
        await settled();
        check();
      });
    }

    const registry = () => TestBed.inject(DocumentRegistry);
    const barButton = (label: string) =>
      element.querySelector<HTMLButtonElement>(`hx-activity-bar button[aria-label="${label}"]`);
    const view = () => element.querySelector<HTMLElement>('app-explorer-view')!;
    const sidebar = () => element.querySelector<HTMLElement>('.hx-app-shell-sidebar')!;
    const items = () => [...view().querySelectorAll<HTMLElement>('[role=treeitem]')];
    const labelOf = (item: HTMLElement) =>
      item.querySelector(':scope > div .hx-tree-node-label')!.textContent!.trim();
    const item = (name: string) => items().find((one) => labelOf(one) === name)!;
    const row = (name: string) => item(name).querySelector<HTMLElement>(':scope > div')!;
    const names = () => items().map(labelOf);
    const selected = () =>
      items()
        .filter((one) => one.getAttribute('aria-selected') === 'true')
        .map(labelOf);
    const press = (name: string, key: string) =>
      item(name).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    const viewButton = (what: 'open-folder' | 'refresh') =>
      view().querySelector<HTMLButtonElement>(`[data-${what}]`)!;

    async function openFolder(): Promise<void> {
      await until(() => expect(barButton('Explorer')).not.toBeNull());
      barButton('Explorer')!.click();
      await until(() => expect(view()?.querySelector('[data-open-folder]')).toBeTruthy());
      host.pickNextFolder('shop');
      viewButton('open-folder').click();
      await until(() => expect(items().length).toBeGreaterThan(0));
    }

    it('has neither view nor button for a host without folders', async () => {
      configure({ abilities: ['files', 'native-menu'] });
      await start();
      await until(() => expect(host.commands.map(({ id }) => id)).toContain('open'));

      expect(barButton('Diagrams')).not.toBeNull();
      expect(barButton('Explorer')).toBeNull();
      expect(element.querySelector('[data-open-folder]')).toBeNull();
      expect(host.commands.map(({ id }) => id)).not.toContain('open-folder');
    });

    it('offers Open Folder on the start page, and then shows the view', async () => {
      configure({ files });
      await start();

      await until(() => expect(element.querySelector('cx-shell .empty')).not.toBeNull());
      const button = element.querySelector<HTMLButtonElement>('cx-shell [data-open-folder]')!;
      expect(button.textContent?.trim()).toBe('Open Folder…');
      expect(element.querySelector('app-explorer-view')).toBeNull();
      host.pickNextFolder('shop');
      button.click();

      await until(() => expect(names()).toEqual(['sales', 'orders.uml.yaml', 'stock.uml.yaml']));
      expect(barButton('Explorer')!.getAttribute('aria-pressed')).toBe('true');
      expect(view().querySelector('h3')?.textContent).toBe('shop');
    });

    it('keeps the start page when the folder dialog of its button is cancelled', async () => {
      configure({ files });
      await start();
      await until(() => expect(element.querySelector('cx-shell .empty')).not.toBeNull());
      const picked = vi.spyOn(host, 'openFolder');

      element.querySelector<HTMLButtonElement>('cx-shell [data-open-folder]')!.click();
      await expect(picked.mock.results[0]!.value).resolves.toBeNull();
      await settled();

      expect(element.querySelector('cx-shell .empty')).not.toBeNull();
      expect(element.querySelector('app-explorer-view')).toBeNull();
    });

    it('offers Open Folder in the view without a folder', async () => {
      configure({ files });
      await start();
      await until(() => expect(barButton('Explorer')).not.toBeNull());
      barButton('Explorer')!.click();

      await until(() => expect(view()?.textContent).toContain('No folder is open.'));
      expect(viewButton('open-folder').textContent?.trim()).toBe('Open Folder…');
      expect(view().querySelector('[data-refresh]')).toBeNull();
    });

    it('has the command Open Folder, which shows the view in a closed sidebar', async () => {
      configure({ files });
      localStorage.setItem('cartouche.sidebar-open', '0');
      await start();
      await until(() => expect(host.commands.map(({ id }) => id)).toContain('open-folder'));
      // The palette reads the same list.
      const command = () =>
        TestBed.inject(MenuCommands)
          .commands()
          .find(({ id }) => id === 'open-folder')!;
      expect(command()).toMatchObject({ label: 'Open Folder…', group: 'File' });

      // Cancelled: nothing changes.
      command().run();
      await settled();
      expect(element.querySelector('app-explorer-view')).toBeNull();
      expect(sidebar().hidden).toBe(true);

      host.pickNextFolder('shop');
      // Another press.
      await new Promise((resolve) => setTimeout(resolve));
      command().run();
      await until(() => expect(names()).toContain('orders.uml.yaml'));
      expect(sidebar().hidden).toBe(false);
    });

    it('takes the folder the host kept', async () => {
      const before = new MemoryHost({ files });
      before.pickNextFolder('shop');
      await before.openFolder();
      configure({ windowOf: before, files });
      await start();
      await until(() => expect(barButton('Explorer')).not.toBeNull());
      barButton('Explorer')!.click();

      await until(() => expect(names()).toContain('orders.uml.yaml'));
    });

    it('opens a file by click and by keys, and activates the tab it has', async () => {
      configure({ files });
      await start();
      await openFolder();
      const opened = vi.spyOn(host, 'openEntry');

      row('orders.uml.yaml').click();
      await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
      expect(selected()).toEqual(['orders.uml.yaml']);

      press('sales', 'Enter');
      await until(() => expect(names()).toContain('invoices.uml.yaml'));
      expect(selected()).toEqual(['orders.uml.yaml']);
      press('invoices.uml.yaml', ' ');
      await until(() => expect(registry().active()?.store.name()).toBe('invoices.uml.yaml'));
      expect(selected()).toEqual(['invoices.uml.yaml']);

      press('orders.uml.yaml', 'Enter');
      await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
      expect(registry().documents()).toHaveLength(2);
      expect(opened).toHaveBeenCalledTimes(2);

      // The mark follows the tab that is chosen elsewhere.
      registry().activate(registry().documents()[1]!.id);
      await until(() => expect(selected()).toEqual(['invoices.uml.yaml']));

      // A click closes a folder, and leaves the mark where it is.
      row('sales').click();
      await until(() => expect(names()).not.toContain('invoices.uml.yaml'));
      expect(selected()).toEqual([]);
    });

    it('marks unsaved, changed and deleted files differently, also for screen readers', async () => {
      configure({ files });
      await start();
      await openFolder();
      for (const name of ['orders.uml.yaml', 'stock.uml.yaml']) {
        row(name).click();
        await until(() => expect(selected()).toEqual([name]));
      }
      const [orders, stock] = registry().documents();
      const marks = (name: string) =>
        [...row(name).querySelectorAll('[data-mark]')].map((mark) =>
          mark.getAttribute('data-mark'),
        );
      expect(marks('orders.uml.yaml')).toEqual([]);

      stock!.store.takeOver(stock!.store.kind.parse(model('Unsaved')).model);
      await until(() => expect(marks('stock.uml.yaml')).toEqual(['unsaved']));
      expect(row('stock.uml.yaml').textContent).toContain('(unsaved changes)');

      host.writeFile('shop/stock.uml.yaml', model('Other'));
      await until(() => expect(marks('stock.uml.yaml')).toEqual(['changed', 'unsaved']));
      expect(row('stock.uml.yaml').textContent).toContain('(changed outside the editor)');

      host.removeFile('shop/orders.uml.yaml');
      await until(() => expect(marks('orders.uml.yaml')).toContain('deleted'));
      expect(row('orders.uml.yaml').textContent).toContain('(deleted)');

      // It keeps its place while it is open, and its tab can be chosen there.
      window.dispatchEvent(new Event('focus'));
      await settled();
      expect(names()).toContain('orders.uml.yaml');
      row('orders.uml.yaml').click();
      await until(() => expect(registry().active()?.id).toBe(orders!.id));
      registry().close(orders!.id);
      await until(() => expect(names()).not.toContain('orders.uml.yaml'));
    });

    it('keeps the folder of a deleted file while the file is open', async () => {
      configure({ files });
      await start();
      await openFolder();
      press('sales', 'Enter');
      await until(() => expect(names()).toContain('invoices.uml.yaml'));
      row('invoices.uml.yaml').click();
      await until(() => expect(selected()).toEqual(['invoices.uml.yaml']));

      host.removeFolder('shop/sales');
      viewButton('refresh').click();
      await until(() => expect(row('invoices.uml.yaml').textContent).toContain('(deleted)'));
      expect(names()).toEqual(['sales', 'invoices.uml.yaml', 'orders.uml.yaml', 'stock.uml.yaml']);
    });

    it('lists again by button and on window focus, and keeps folders expanded', async () => {
      configure({ files });
      await start();
      await openFolder();
      press('sales', 'ArrowRight');
      await until(() => expect(names()).toContain('invoices.uml.yaml'));

      host.writeFile('shop/sales/new.uml.yaml', model('New'));
      viewButton('refresh').click();
      await until(() => expect(names()).toContain('new.uml.yaml'));
      expect(names()).toContain('invoices.uml.yaml');

      host.writeFile('shop/later.uml.yaml', model('Later'));
      window.dispatchEvent(new Event('focus'));
      await until(() => expect(names()).toContain('later.uml.yaml'));
      expect(item('sales').getAttribute('aria-expanded')).toBe('true');
    });

    it('lists once more after requests during a listing', async () => {
      configure({ files });
      await start();
      await openFolder();
      const list = host.listFolder.bind(host);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const listed = vi.spyOn(host, 'listFolder').mockImplementationOnce(async (...args) => {
        await held;
        return list(...args);
      });

      for (let n = 0; n < 3; n++) window.dispatchEvent(new Event('focus'));
      expect(listed).toHaveBeenCalledTimes(1);
      release();
      await until(() => expect(listed).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve));
      expect(listed).toHaveBeenCalledTimes(2);
    });

    it('says that a listing is cut', async () => {
      configure({ files, folderLimits: { entries: 1 } });
      await start();
      await openFolder();

      expect(view().querySelector('[role=status]')?.textContent).toContain(
        'the list stops at 1 files and folders',
      );
    });

    it('says why a file could not be opened or the folder not listed', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      configure({ files });
      await start();
      await openFolder();

      host.removeFile('shop/stock.uml.yaml');
      row('stock.uml.yaml').click();
      await until(() => {
        expect(element.querySelector('cx-shell [role=alert]')?.textContent).toContain(
          '"stock.uml.yaml" could not be opened',
        );
        expect(names()).not.toContain('stock.uml.yaml');
      });

      host.removeFolder('shop');
      viewButton('refresh').click();
      await until(() =>
        expect(view().querySelector('[role=alert]')?.textContent).toContain(
          'The folder could not be listed',
        ),
      );
    });

    it('says why a folder could not be opened, and marks one that cannot be read', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      configure({ files });
      await start();
      await until(() => expect(element.querySelector('cx-shell [data-open-folder]')).toBeTruthy());
      vi.spyOn(host, 'openFolder').mockRejectedValueOnce(new HostError('denied', 'Not allowed.'));
      element.querySelector<HTMLButtonElement>('cx-shell [data-open-folder]')!.click();
      await until(() =>
        expect(view()?.querySelector('[role=alert]')?.textContent).toContain('Not allowed.'),
      );

      const list = host.listFolder.bind(host);
      vi.spyOn(host, 'listFolder').mockImplementationOnce(async (...args) => {
        const { root } = await list(...args);
        const locked = { kind: 'folder' as const, name: 'locked', key: 'shop/locked' };
        return {
          root: { ...root, entries: [{ ...locked, entries: [], unreadable: true }] },
        };
      });
      host.pickNextFolder('shop');
      viewButton('open-folder').click();

      await until(() => expect(names()).toEqual(['locked']));
      expect(row('locked').textContent).toContain('(cannot be read)');
      expect(view().querySelector('[role=alert]')).toBeNull();
    });

    it('closes the sidebar over a narrow editor when a file is chosen', async () => {
      configure({ files });
      await start();
      await openFolder();
      setWidth(600);
      window.dispatchEvent(new Event('resize'));
      await settled();
      barButton('Explorer')!.click();
      await until(() => expect(sidebar().hidden).toBe(false));

      row('orders.uml.yaml').click();

      await until(() => expect(sidebar().hidden).toBe(true));
      expect(document.activeElement).toBe(barButton('Explorer'));
    });

    it('expands the folder of the document shown once a refresh lists it', async () => {
      configure({ files });
      await start();
      await openFolder();
      host.writeFile('shop/fresh/new.uml.yaml', model('New'));
      host.requestOpen('shop/fresh/new.uml.yaml');
      await until(() => expect(registry().active()?.store.name()).toBe('new.uml.yaml'));
      expect(names()).not.toContain('fresh');

      viewButton('refresh').click();

      await until(() => expect(selected()).toEqual(['new.uml.yaml']));
      expect(item('fresh').getAttribute('aria-expanded')).toBe('true');
    });

    describe('new and rename', () => {
      const dialog = () => view().querySelector('dialog')!;
      // The dialog of a new name is one of Helix, which is drawn in an overlay.
      const renameDialog = () => document.querySelector<HTMLElement>('[role=dialog]');
      const open = () => renameDialog() ?? view().querySelector('dialog');
      const field = () => open()!.querySelector<HTMLInputElement>('input')!;
      const alert = () => open()?.textContent;

      function type(value: string): void {
        field().value = value;
        field().dispatchEvent(new Event('input'));
      }

      const enter = () =>
        field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      const contextMenu = (target: Element) =>
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      const entries = () =>
        [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].map((entry) =>
          entry.textContent!.trim(),
        );
      const pickEntry = (label: string) =>
        [...document.querySelectorAll<HTMLElement>('[role=menuitem]')]
          .find((entry) => entry.textContent!.trim() === label)!
          .click();

      async function newIn(target: Element): Promise<void> {
        contextMenu(target);
        await until(() => expect(entries()).toContain('New Diagram…'));
        pickEntry('New Diagram…');
        await until(() => expect(view().querySelector('input[data-new-name]')).not.toBeNull());
      }

      async function renaming(name: string): Promise<void> {
        press(name, 'F2');
        await until(() => expect(renameDialog()?.querySelector('input')).toBeTruthy());
      }

      const create = () =>
        dialog().querySelector<HTMLButtonElement>('button[data-start=empty]')!.click();

      it('makes a diagram of the kind in the folder of the context menu, and opens it', async () => {
        configure({ files });
        await start();
        await openFolder();
        await newIn(row('sales'));
        expect(dialog().querySelector('[data-start=sample]')).toBeNull();

        type('returns');
        create();

        await until(() => expect(registry().active()?.store.name()).toBe('returns.uml.yaml'));
        expect(host.readFile('shop/sales/returns.uml.yaml')).toContain('kind: class-diagram');
        expect(host.readFile('shop/sales/returns.uml.yaml')).toContain('name: returns');
        expect(registry().active()!.store.dirty()).toBe(false);
        expect(view().querySelector('dialog')).toBeNull();
        await until(() => expect(selected()).toEqual(['returns.uml.yaml']));
      });

      it('makes it beside the file of the context menu, or in the chosen folder', async () => {
        configure({ files });
        await start();
        await openFolder();
        press('sales', 'ArrowRight');
        await until(() => expect(names()).toContain('invoices.uml.yaml'));
        await newIn(row('invoices.uml.yaml'));
        type('beside');
        enter();
        await until(() => expect(host.readFile('shop/sales/beside.uml.yaml')).toBeDefined());

        view().querySelector<HTMLButtonElement>('[data-new-file]')!.click();
        await until(() => expect(view().querySelector('input[data-new-name]')).not.toBeNull());
        type('top.uml.yaml');
        enter();
        await until(() => expect(host.readFile('shop/top.uml.yaml')).toBeDefined());
      });

      it.each([
        ['orders', 'orders.uml.yaml exists already.'],
        ['  ', 'Give the file a name.'],
        ['a/b', 'A file name cannot hold'],
        ['a\\b', 'A file name cannot hold'],
        ['..', '".." is no file name.'],
      ])('refuses the new name %j and writes nothing', async (name, message) => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        configure({ files });
        await start();
        await openFolder();
        const made = vi.spyOn(host, 'createFile');
        await newIn(row('orders.uml.yaml'));
        type(name);
        create();

        await until(() => expect(alert()).toContain(message));
        expect(host.readFile('shop/orders.uml.yaml')).toBe(files['shop/orders.uml.yaml']);
        expect(made.mock.calls.length).toBe(name === 'orders' ? 1 : 0);
        expect(registry().documents()).toEqual([]);

        await renaming('stock.uml.yaml');
        type(name);
        enter();
        await until(() => expect(renameDialog()?.textContent).toContain(message));
        expect(host.readFile('shop/orders.uml.yaml')).toBe(files['shop/orders.uml.yaml']);
        expect(host.readFile('shop/stock.uml.yaml')).toBe(files['shop/stock.uml.yaml']);
      });

      it('renames by F2 with the ending kept, and the tab saves to the new file', async () => {
        configure({ files });
        await start();
        await openFolder();
        row('orders.uml.yaml').click();
        await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
        const tab = registry().active()!;
        tab.store.apply((model) => ({ ...(model as object), name: 'Changed' }));

        const keys = vi.fn<(event: Event) => void>();
        document.addEventListener('keydown', keys);
        await renaming('orders.uml.yaml');
        // The key is the tree's alone, or the diagram would name its selected element too.
        expect(keys).not.toHaveBeenCalled();
        document.removeEventListener('keydown', keys);
        expect(field().value).toBe('orders');
        type('purchases');
        enter();

        await until(() => expect(names()).toContain('purchases.uml.yaml'));
        await settled();
        expect(names()).not.toContain('orders.uml.yaml');
        expect(registry().documents()).toEqual([tab]);
        expect(tab.store.name()).toBe('purchases.uml.yaml');
        expect(tab.store.dirty()).toBe(true);
        expect(tab.store.canUndo()).toBe(true);
        expect(TestBed.inject(FileWatch).changes().size).toBe(0);
        expect(TestBed.inject(FileWatch).deleted(tab.id)).toBe(false);

        await TestBed.inject(DocumentFiles).save(tab);

        expect(host.readFile('shop/purchases.uml.yaml')).toContain('name: Changed');
        expect(host.readFile('shop/orders.uml.yaml')).toBeUndefined();
        expect(host.questions).toEqual([]);
        // The new name is watched.
        await settled();
        host.removeFile('shop/purchases.uml.yaml');
        await until(() => expect(TestBed.inject(FileWatch).deleted(tab.id)).toBe(true));
      });

      it('renames a file without a tab by the context menu', async () => {
        configure({ files });
        await start();
        await openFolder();
        contextMenu(row('stock.uml.yaml'));
        await until(() => expect(entries()).toContain('Rename…'));
        pickEntry('Rename…');
        await until(() => expect(renameDialog()?.querySelector('input')).toBeTruthy());
        type('store');
        document.querySelector<HTMLButtonElement>('[data-rename]')!.click();

        await until(() => expect(names()).toContain('store.uml.yaml'));
        expect(host.readFile('shop/store.uml.yaml')).toBe(files['shop/stock.uml.yaml']);
        expect(host.readFile('shop/stock.uml.yaml')).toBeUndefined();
        expect(renameDialog()).toBeNull();
        expect(registry().documents()).toEqual([]);
      });

      it('keeps the tab and watches the old file when the rename fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        configure({ files });
        await start();
        await openFolder();
        row('orders.uml.yaml').click();
        await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
        const tab = registry().active()!;
        const ref = tab.store.file();
        host.failNextWrite('no-space');

        await renaming('orders.uml.yaml');
        type('purchases');
        enter();

        await until(() => expect(alert()).toContain('no-space'));
        expect(tab.store.file()).toBe(ref);
        expect(tab.store.name()).toBe('orders.uml.yaml');
        host.removeFile('shop/orders.uml.yaml');
        await until(() => expect(TestBed.inject(FileWatch).deleted(tab.id)).toBe(true));
      });

      it('does not rename a document while it is saved', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        configure({ files });
        await start();
        await openFolder();
        row('orders.uml.yaml').click();
        await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
        const save = host.save.bind(host);
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(host, 'save').mockImplementationOnce(async (...args) => {
          await held;
          return save(...args);
        });
        const saved = TestBed.inject(DocumentFiles).save(registry().active());

        await renaming('orders.uml.yaml');
        type('purchases');
        enter();
        await until(() => expect(alert()).toContain('is being saved'));
        release();
        await saved;

        expect(host.readFile('shop/purchases.uml.yaml')).toBeUndefined();
      });

      it('offers no rename to a host that cannot, and closes on Escape', async () => {
        configure({ files, abilities: ['files', 'folders', 'native-menu'] });
        await start();
        await openFolder();
        press('orders.uml.yaml', 'F2');
        contextMenu(row('orders.uml.yaml'));
        await until(() => expect(entries()).toEqual(['New Diagram…']));
        expect(view().querySelector('dialog')).toBeNull();

        pickEntry('New Diagram…');
        await until(() => expect(view().querySelector('dialog')).not.toBeNull());
        dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
        await until(() => expect(view().querySelector('dialog')).toBeNull());
      });

      const del = (name: string) => press(name, 'Delete');
      const orders = 'shop/orders.uml.yaml';

      async function openOrders() {
        configure({ files });
        await start();
        await openFolder();
        row('orders.uml.yaml').click();
        await until(() => expect(registry().active()?.store.name()).toBe('orders.uml.yaml'));
        return registry().active()!;
      }

      const change = (tab: ReturnType<typeof registry.prototype.active>) =>
        tab!.store.apply((model: unknown) => ({ ...(model as object), name: 'Changed' }));

      it('asks by name, with Cancel first, and moves the file to the trash', async () => {
        configure({ files });
        await start();
        await openFolder();
        host.answerNext('trash');

        del('orders.uml.yaml');

        await until(() => expect(names()).toEqual(['sales', 'stock.uml.yaml']));
        expect(host.trashed).toEqual([orders]);
        expect(host.questions[0]!.message).toBe('Move "orders.uml.yaml" to the trash?');
        expect(host.questions[0]!.answers.map(({ id }) => id)).toEqual(['cancel', 'trash']);
      });

      it('asks once for a held or repeated Delete, and gives the focus back to the tree', async () => {
        configure({ files });
        await start();
        await openFolder();
        const tree = item('orders.uml.yaml');
        tree.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Delete', repeat: true, bubbles: true }),
        );
        await settled();
        expect(host.questions).toEqual([]);

        tree.focus();
        host.answerNext('trash');
        del('orders.uml.yaml');
        del('orders.uml.yaml');

        await until(() => expect(names()).not.toContain('orders.uml.yaml'));
        await until(() => expect(document.activeElement).toBe(items()[0]));
        expect(host.questions).toHaveLength(1);
      });

      it.each(['cancel', 'escape'])('keeps the file after %s', async (how) => {
        configure({ files });
        await start();
        await openFolder();
        if (how === 'cancel') host.answerNext('cancel');
        else host.cancelNextDialog();

        del('orders.uml.yaml');
        await until(() => expect(host.questions).toHaveLength(1));

        expect(host.readFile(orders)).toBeDefined();
        expect(host.trashed).toEqual([]);
        expect(names()).toContain('orders.uml.yaml');
      });

      it('keeps the open tab, marked as deleted, and saving it asks for a place', async () => {
        const tab = await openOrders();
        change(tab);
        host.answerNext('trash');

        del('orders.uml.yaml');

        await until(() => expect(host.trashed).toEqual([orders]));
        expect(host.questions[0]!.message).toContain('It has unsaved changes');
        await until(() =>
          expect(item('orders.uml.yaml').querySelector('[data-mark=deleted]')).not.toBeNull(),
        );
        expect(registry().active()).toBe(tab);
        expect(TestBed.inject(FileWatch).deleted(tab.id)).toBe(true);
        expect(TestBed.inject(FileWatch).changes().get(tab.id)).toBe('deleted');

        host.saveNextAs('shop/again.uml.yaml');
        await TestBed.inject(DocumentFiles).save(tab);

        expect(host.readFile(orders)).toBeUndefined();
        expect(host.readFile('shop/again.uml.yaml')).toContain('name: Changed');
      });

      it('counts a saved tab as unsaved once its file is in the trash', async () => {
        const tab = await openOrders();
        host.answerNext('trash');

        del('orders.uml.yaml');

        await until(() => expect(tab.store.dirty()).toBe(true));
        expect(host.questions[0]!.message).not.toContain('unsaved');
      });

      it('leaves file, tree and tab when the system refuses, and says why', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const tab = await openOrders();
        const ref = tab.store.file();
        const before = names();
        host.failNextWrite('denied');
        host.answerNext('trash');

        del('orders.uml.yaml');

        await until(() =>
          expect(element.textContent).toContain(
            '"orders.uml.yaml" could not be moved to the trash: The write failed: denied.',
          ),
        );
        expect(host.readFile(orders)).toBeDefined();
        expect(names()).toEqual(before);
        expect(tab.store.file()).toBe(ref);
        expect(tab.store.dirty()).toBe(false);
        expect(TestBed.inject(FileWatch).deleted(tab.id)).toBe(false);
      });

      it('does not delete a document while it is saved', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const tab = await openOrders();
        const save = host.save.bind(host);
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(host, 'save').mockImplementationOnce(async (...args) => {
          await held;
          return save(...args);
        });
        const saved = TestBed.inject(DocumentFiles).save(tab);
        host.answerNext('trash');

        del('orders.uml.yaml');

        await until(() => expect(element.textContent).toContain('is being saved'));
        release();
        await saved;
        expect(host.trashed).toEqual([]);
      });

      it('deletes by the context menu', async () => {
        configure({ files });
        await start();
        await openFolder();
        host.answerNext('trash');
        contextMenu(row('stock.uml.yaml'));
        await until(() => expect(entries()).toContain('Delete…'));

        pickEntry('Delete…');

        await until(() => expect(host.trashed).toEqual(['shop/stock.uml.yaml']));
      });

      it('keeps Delete on a row of the tree from the diagram, and only there', async () => {
        configure({ files });
        await start();
        await openFolder();
        const reached = vi.fn<(event: Event) => void>();
        document.addEventListener('keydown', reached);
        try {
          del('sales');
          host.answerNext('cancel');
          del('orders.uml.yaml');
          expect(reached).not.toHaveBeenCalled();
          view().dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
          expect(reached).toHaveBeenCalledTimes(1);
        } finally {
          document.removeEventListener('keydown', reached);
        }
        await until(() => expect(host.questions).toHaveLength(1));
      });

      it('offers no delete to a host that cannot', async () => {
        configure({ files, abilities: ['files', 'folders', 'native-menu'] });
        await start();
        await openFolder();

        const reached = vi.fn<(event: Event) => void>();
        document.addEventListener('keydown', reached);
        try {
          del('orders.uml.yaml');
          del('sales');
          press('orders.uml.yaml', 'F2');
          // Not the diagram's keys either.
          expect(reached).not.toHaveBeenCalled();
        } finally {
          document.removeEventListener('keydown', reached);
        }
        contextMenu(row('orders.uml.yaml'));

        await until(() => expect(entries()).toEqual(['New Diagram…']));
        expect(host.questions).toEqual([]);
      });
    });
  });
});
