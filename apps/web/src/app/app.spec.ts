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

  it('switches from the system theme to light, dark and back, and says so on the button', async () => {
    const element = await render();
    const button = element.querySelector('button.theme') as HTMLButtonElement;
    const click = async () => {
      button.click();
      await TestBed.inject(ApplicationRef).whenStable();
    };

    expect(button.textContent?.trim()).toBe('Light theme');
    expect(button.querySelector('cx-icon svg')).not.toBeNull();
    await click();
    expect(button.textContent?.trim()).toBe('Dark theme');
    expect(document.documentElement.classList).not.toContain('app-dark');
    await click();
    expect(button.textContent?.trim()).toBe('System theme');
    expect(document.documentElement.classList).toContain('app-dark');
    await click();
    expect(button.textContent?.trim()).toBe('Light theme');
  });

  it('shows Open in the header, and no action that does not exist yet', async () => {
    const element = await render();

    const buttons = [...element.querySelectorAll('hx-app-toolbar button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual(['Open…', 'Light theme']);
  });
});
