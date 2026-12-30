import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { appConfig } from './app.config';

// jsdom has no ResizeObserver; the frame and f-flow use it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('App theme menu', () => {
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

  it('shows the remembered choice', async () => {
    localStorage.setItem('cartouche-theme', 'dark');
    const element = await render();

    expect(themeButton(element).textContent?.trim()).toBe('Dark theme');
  });
});
