import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { Home } from './home';

describe('Home', () => {
  it('starts with the icon and one sentence, and no action of a kind', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.empty img')?.getAttribute('src')).toBe('icon.svg');
    expect(element.textContent).toContain('No document is open.');
    expect(element.querySelectorAll('button')).toHaveLength(0);
    expect(element.querySelector('[role=tablist]')).toBeNull();
    expect(element.querySelector('cx-canvas')).toBeNull();
  });
});
