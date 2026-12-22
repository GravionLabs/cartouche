import { ApplicationRef, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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

  it('offers the four themes and applies and remembers the chosen one', async () => {
    const element = await render();
    const select = element.querySelector('select[aria-label="Theme"]') as HTMLSelectElement;
    const choose = async (value: string) => {
      select.value = value;
      select.dispatchEvent(new Event('change'));
      await TestBed.inject(ApplicationRef).whenStable();
    };
    const classes = () => [...document.documentElement.classList];

    expect([...select.options].map((option) => option.textContent?.trim())).toEqual([
      'System theme',
      'Light theme',
      'Dark theme',
      'High contrast',
    ]);
    expect(select.value).toBe('system');
    await choose('high-contrast');
    expect(classes()).toEqual(['app-dark', 'app-high-contrast']);
    expect(localStorage.getItem('cartouche-theme')).toBe('high-contrast');
    await choose('dark');
    expect(classes()).toEqual(['app-dark']);
    await choose('light');
    expect(classes()).toEqual([]);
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

    expect(element.querySelector('select')?.value).toBe('dark');
  });

  it('offers New and Open in the header, and no action that does not exist', async () => {
    const element = await render();

    const buttons = [...element.querySelectorAll('hx-app-toolbar button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['New…', 'Open…']);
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
