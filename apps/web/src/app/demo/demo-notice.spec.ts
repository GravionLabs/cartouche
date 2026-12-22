import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from '../app';
import { appConfig } from '../app.config';
import { DEMO_NOTICE_KEY } from './demo-notice';
import { demoProviders as demo } from './demo-providers.demo';

// jsdom has no ResizeObserver; the frame uses it.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

describe('the demo notice', () => {
  beforeEach(() => localStorage.clear());

  async function render(providers = [...appConfig.providers, ...demo]): Promise<HTMLElement> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  const notice = (element: HTMLElement) => element.querySelector('app-demo-notice [role=status]');

  it('is not part of the normal app', async () => {
    const element = await render(appConfig.providers);

    expect(element.querySelector('app-demo-notice')).toBeNull();
  });

  it('says that diagrams stay in this browser and leads to the guide', async () => {
    const element = await render();

    expect(notice(element)?.textContent).toContain('Your diagrams stay in this browser');
    expect(notice(element)?.querySelector('a')?.getAttribute('href')).toBe('../guide/');
  });

  it('stays closed once closed', async () => {
    const element = await render();

    element.querySelector<HTMLButtonElement>('app-demo-notice button')!.click();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(notice(element)).toBeNull();
    expect(localStorage.getItem(DEMO_NOTICE_KEY)).toBe('1');
    expect(notice(await render())).toBeNull();
  });

  it('shows and closes when the browser keeps nothing', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const element = await render();
    expect(notice(element)).not.toBeNull();

    element.querySelector<HTMLButtonElement>('app-demo-notice button')!.click();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(notice(element)).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });
});
