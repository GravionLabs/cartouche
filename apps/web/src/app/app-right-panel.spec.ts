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

describe('App right panel and its rail', () => {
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
});
