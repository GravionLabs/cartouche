import { TestBed } from '@angular/core/testing';
import { Theme } from '@gravionlabs/cartouche-editor';
import { followVsCodeTheme, themeOf } from './vscode-theme';

const classes = (names: string) => {
  const body = document.createElement('body');
  body.className = names;
  return body.classList;
};

describe('themeOf', () => {
  it.each([
    ['vscode-light', 'light'],
    ['vscode-dark', 'dark'],
    ['vscode-high-contrast', 'high-contrast'],
    // VS Code gives high contrast light both classes.
    ['vscode-high-contrast vscode-high-contrast-light', 'light'],
    ['vscode-high-contrast-light', 'light'],
  ])('maps "%s" to %s', (names, theme) => {
    expect(themeOf(classes(names))).toBe(theme);
  });

  it('says nothing while VS Code has said nothing', () => {
    expect(themeOf(classes('vscode-reduce-motion'))).toBeNull();
  });
});

describe('followVsCodeTheme', () => {
  it('takes the theme at the start and each time it changes', async () => {
    const body = document.createElement('body');
    body.className = 'vscode-dark';

    TestBed.runInInjectionContext(() => followVsCodeTheme(body));
    const theme = TestBed.inject(Theme);
    expect(theme.name()).toBe('dark');

    body.className = 'vscode-high-contrast';
    await vi.waitFor(() => expect(theme.name()).toBe('high-contrast'));

    body.className = 'vscode-light';
    await vi.waitFor(() => expect(theme.name()).toBe('light'));
  });
});
