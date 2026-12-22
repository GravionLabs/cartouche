import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { Home } from './home';

describe('Home', () => {
  it('starts with the icon, one sentence, the action of its kind and Open', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.empty img')?.getAttribute('src')).toBe('icon.svg');
    expect(element.textContent).toContain('No document is open.');
    // Those of the closed dialog of the shortcuts are not on the page.
    const buttons = [...element.querySelectorAll('button')].filter((b) => !b.closest('dialog'));
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'New class diagram',
      'Open…',
    ]);
    expect(element.querySelector('[role=tablist]')).toBeNull();
    expect(element.querySelector('cx-canvas')).toBeNull();
  });
});
