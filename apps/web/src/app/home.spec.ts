import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { Home } from './home';

describe('Home', () => {
  it('starts with the icon, one sentence, a new document of each kind and Open', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.empty img')?.getAttribute('src')).toBe('icon.svg');
    expect(element.textContent).toContain('No document is open.');
    const buttons = [...element.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'New class diagram',
      'New sequence diagram',
      'Open…',
    ]);
    expect(element.querySelector('[role=tablist]')).toBeNull();
    expect(element.querySelector('cx-canvas')).toBeNull();
  });
});
