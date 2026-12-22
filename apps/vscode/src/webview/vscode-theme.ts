import { DestroyRef, inject } from '@angular/core';
import { Theme, type ThemeName } from '@gravionlabs/cartouche-editor';

/**
 * The theme of Cartouche that goes with the classes VS Code puts on the `<body>` of a webview;
 * `null` while there are none. There is no set for high contrast light, so it takes the light one;
 * its body also has `vscode-high-contrast`, so it is asked for first.
 */
export function themeOf(classes: Pick<DOMTokenList, 'contains'>): ThemeName | null {
  if (classes.contains('vscode-high-contrast-light')) return 'light';
  if (classes.contains('vscode-high-contrast')) return 'high-contrast';
  if (classes.contains('vscode-dark')) return 'dark';
  return classes.contains('vscode-light') ? 'light' : null;
}

/**
 * Gives the editor the theme of VS Code, now and when it changes. VS Code writes the classes itself,
 * also after it loads the page again, and may do so only after the scripts have started. To be
 * called in an injection context.
 */
export function followVsCodeTheme(body: HTMLElement): void {
  const theme = inject(Theme);
  const follow = () => theme.setHostTheme(themeOf(body.classList));
  const observer = new MutationObserver(follow);
  observer.observe(body, { attributeFilter: ['class'] });
  inject(DestroyRef).onDestroy(() => observer.disconnect());
  follow();
}
