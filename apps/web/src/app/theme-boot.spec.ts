import { TestBed } from '@angular/core/testing';
import { Theme, THEME_CHOICES, THEME_STORAGE_KEY } from '@gravionlabs/cartouche-editor';
import boot from '../../public/theme-boot.js' with { loader: 'text' };
import index from '../index.html' with { loader: 'text' };

/** Runs the script as the page does before the app, and returns the classes it sets. */
function booted(stored: string | null, system: readonly string[]): string[] {
  const root = document.createElement('html');
  // The file the page loads is what runs here; it cannot be imported as a module.
  // oxlint-disable-next-line typescript/no-implied-eval
  new Function('document', 'localStorage', 'matchMedia', boot)(
    { documentElement: root },
    { getItem: (key: string) => (key === THEME_STORAGE_KEY ? stored : null) },
    (query: string) => ({ matches: system.includes(query) }),
  );
  return [...root.classList];
}

describe('theme-boot.js', () => {
  const dark = '(prefers-color-scheme: dark)';
  const more = '(prefers-contrast: more)';

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('runs before anything of the body', () => {
    expect(index.indexOf('<script src="theme-boot.js">')).toBeGreaterThan(0);
    expect(index.indexOf('<script src="theme-boot.js">')).toBeLessThan(index.indexOf('<body>'));
  });

  for (const stored of [null, 'nonsense', ...THEME_CHOICES]) {
    for (const system of [[], [dark], [more], [dark, more]]) {
      it(`agrees with the service for ${stored} and [${system.join(' ')}]`, async () => {
        vi.stubGlobal('matchMedia', (query: string) => ({
          matches: system.includes(query),
          addEventListener: () => {},
          removeEventListener: () => {},
        }));
        if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored);
        TestBed.inject(Theme);
        TestBed.tick();

        expect(booted(stored, system)).toEqual([...document.documentElement.classList]);
      });
    }
  }
});
