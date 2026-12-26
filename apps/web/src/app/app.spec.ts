import { ApplicationRef, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  classDiagramEditor,
  type DiagramEditorKind,
  DocumentRegistry,
  NewDocuments,
} from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';
import { App } from './app';
import { appConfig } from './app.config';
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

    expect(bar(element)).toEqual([
      'New…',
      'Open…',
      'Save',
      'Save as…',
      'Export',
      'System theme',
      'Source',
    ]);
  });

  it('adds Walkthrough to the bar of a sequence diagram, before Source', async () => {
    const element = await withDocument(sequenceEditor);

    expect(bar(element).slice(-3)).toEqual(['System theme', 'Walkthrough', 'Source']);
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

  it('shows the banner for an error nobody handled', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const element = await render();

    TestBed.inject(ErrorHandler).handleError(new Error('Broken.'));
    await TestBed.inject(ApplicationRef).whenStable();

    expect(element.querySelector('cx-error-banner [role=alert]')?.textContent).toContain('Broken.');
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
