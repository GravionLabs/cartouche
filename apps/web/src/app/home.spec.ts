import { TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { Home } from './home';

describe('Home', () => {
  it('starts with the tab bar, no open document and no kind to make one', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[role=tablist]')).not.toBeNull();
    expect(element.querySelectorAll('[role=tab]')).toHaveLength(0);
    expect(element.textContent).toContain('No document is open.');
    expect([...element.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('New');
    expect(element.querySelector('cx-canvas')).toBeNull();
  });
});
