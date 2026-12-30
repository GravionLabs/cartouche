import { TestBed } from '@angular/core/testing';
import { EDITOR_KINDS } from '@gravionlabs/cartouche-editor';
import { appConfig } from './app.config';
import { Home } from './home';

describe('Home', () => {
  it('starts with the icon, the name, New, Open, Import and a sample of each kind', async () => {
    TestBed.configureTestingModule({ providers: appConfig.providers });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.empty img')?.getAttribute('src')).toBe('icon.svg');
    expect(element.textContent).toContain('No document is open.');
    // Those of the closed dialog of the shortcuts are not on the page.
    const buttons = [...element.querySelectorAll('button')].filter((b) => !b.closest('dialog'));
    const actions = buttons.filter((button) => !button.matches('[data-sample]'));
    expect(actions.map((button) => button.textContent?.trim())).toEqual([
      'New…',
      'Open…',
      'Import…',
    ]);
    expect(element.querySelector('h1')?.textContent).toBe('Cartouche');
    // One sample for each registered kind that has samples.
    const kinds = TestBed.inject(EDITOR_KINDS).filter((kind) => kind.samples?.length);
    expect(buttons.filter((b) => b.matches('[data-sample]')).map((b) => b.dataset['kind'])).toEqual(
      kinds.map((kind) => kind.id),
    );
    expect(element.querySelector('[role=tablist]')).toBeNull();
    expect(element.querySelector('cx-canvas')).toBeNull();
  });
});
