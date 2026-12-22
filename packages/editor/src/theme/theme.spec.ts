import { TestBed } from '@angular/core/testing';
import { Theme, THEME_STORAGE_KEY } from './theme';

/** A system whose settings the test changes. */
function fakeSystem() {
  const active = new Set<string>();
  const listeners = new Map<string, Set<(event: { matches: boolean }) => void>>();
  vi.stubGlobal('matchMedia', (query: string) => {
    const own = listeners.get(query) ?? new Set();
    listeners.set(query, own);
    return {
      matches: active.has(query),
      addEventListener: (_: string, listener: () => void) => own.add(listener),
      removeEventListener: (_: string, listener: () => void) => own.delete(listener),
    };
  });
  return {
    set(query: string, matches: boolean) {
      if (matches) active.add(query);
      else active.delete(query);
      for (const listener of listeners.get(query) ?? []) listener({ matches });
    },
  };
}

const DARK = '(prefers-color-scheme: dark)';
const MORE = '(prefers-contrast: more)';

describe('Theme', () => {
  let system: ReturnType<typeof fakeSystem>;

  beforeEach(() => {
    system = fakeSystem();
    localStorage.clear();
    document.documentElement.className = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function create(): Theme {
    const theme = TestBed.inject(Theme);
    TestBed.tick();
    return theme;
  }

  function classes(): string[] {
    TestBed.tick();
    return [...document.documentElement.classList];
  }

  it('follows the system while nothing is chosen', () => {
    const theme = create();
    expect(theme.choice()).toBe('system');
    expect(theme.name()).toBe('light');
    expect(classes()).toEqual([]);

    system.set(DARK, true);
    expect(theme.name()).toBe('dark');
    expect(classes()).toEqual(['app-dark']);

    system.set(MORE, true);
    expect(theme.name()).toBe('high-contrast');
    expect(classes()).toEqual(['app-dark', 'app-high-contrast']);

    system.set(DARK, false);
    system.set(MORE, false);
    expect(classes()).toEqual([]);
  });

  it('keeps a choice against the system and remembers it', () => {
    system.set(DARK, true);
    const theme = create();

    theme.choose('light');
    system.set(MORE, true);

    expect(theme.name()).toBe('light');
    expect(classes()).toEqual([]);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('starts with the remembered choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'high-contrast');

    expect(create().name()).toBe('high-contrast');
  });

  it('follows the system again when the user chooses it', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    const theme = create();

    theme.choose('system');

    expect(theme.name()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
  });

  it('takes the theme of a host over choice and system, without remembering it', () => {
    const theme = create();
    theme.choose('light');

    theme.setHostTheme('high-contrast');
    expect(classes()).toEqual(['app-dark', 'app-high-contrast']);
    expect(theme.choice()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    theme.setHostTheme(null);
    expect(theme.name()).toBe('light');
  });

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const theme = create();
    expect(theme.choice()).toBe('system');

    theme.choose('dark');

    expect(theme.name()).toBe('dark');
  });
});
