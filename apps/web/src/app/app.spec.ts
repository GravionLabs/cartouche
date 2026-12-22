import { ApplicationRef, ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { appConfig } from './app.config';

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

  it('shows the remembered choice', async () => {
    localStorage.setItem('cartouche-theme', 'dark');
    const element = await render();

    expect(element.querySelector('select')?.value).toBe('dark');
  });

  it('offers a new document of each registered kind and Open, and no other action', async () => {
    const element = await render();

    const buttons = [...element.querySelectorAll('hx-app-toolbar button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'New class diagram',
      'New sequence diagram',
      'Open…',
    ]);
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
