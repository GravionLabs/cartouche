// The contrast of the borders and grounds of the controls (WCAG 2.2, 1.4.11), which axe does not
// measure: the check of Helix on the views of `contrast.views.ts` in every theme. What stays is in
// `contrast-baseline.json`; docs/STYLEGUIDE.md says what an entry needs.

import { measureControlContrast } from '@gravionlabs/helix-lint/contrast';
import type { Page } from '@playwright/test';
import baseline from './contrast-baseline.json' with { type: 'json' };
import { VIEWS } from './contrast.views';
import { expect, test } from './fixtures';

/** The order of the numbers of an entry of the baseline. */
const THEMES = ['light', 'dark', 'high-contrast'] as const;
const entries: Record<string, { reason: string; found: Record<string, number[]> }> = baseline;

test.use({ sidebar: true });

/** The last step of a selector, without positions and generated numbers: it survives a change around. */
const keyOf = (selector: string) =>
  selector
    .split(' > ')
    .at(-1)!
    .replace(/:nth-of-type\(\d+\)/g, '')
    .replace(/(?<=[-_])\d+/g, 'N');

async function measure(page: Page) {
  // The colors are the final ones only without fading.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important }' });
  return page.evaluate(measureControlContrast);
}

async function inTheme(page: Page, theme: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate((name) => localStorage.setItem('cartouche-theme', name), theme);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(
    theme === 'light' ? /^(?!.*app-dark)/ : /app-dark/,
  );
}

test('every entry of the baseline has a reason and names views and themes there are', () => {
  for (const [key, { reason, found }] of Object.entries(entries)) {
    expect(reason.trim(), key).not.toBe('');
    for (const [view, counts] of Object.entries(found)) {
      expect(Object.keys(VIEWS), `${key}: ${view}`).toContain(view);
      expect(counts, `${key}: ${view}`).toHaveLength(THEMES.length);
      expect(
        counts.some((count) => count > 0),
        `${key}: ${view}`,
      ).toBe(true);
    }
  }
});

for (const [at, theme] of THEMES.entries()) {
  for (const [view, show] of Object.entries(VIEWS)) {
    test(`the controls are seen: ${view}, ${theme}`, async ({ page }) => {
      await inTheme(page, theme);
      await show(page);
      const { failed, notMeasured } = await measure(page);

      // More than listed is a new finding, fewer a stale entry: both fail.
      const found: Record<string, number> = {};
      for (const { selector } of [...failed, ...notMeasured]) {
        found[keyOf(selector)] = (found[keyOf(selector)] ?? 0) + 1;
      }
      const listed = Object.fromEntries(
        Object.entries(entries)
          .map(([key, entry]) => [key, entry.found[view]?.[at] ?? 0] as const)
          .filter(([, count]) => count > 0),
      );
      expect(found, JSON.stringify({ failed, notMeasured }, null, 1)).toEqual(listed);
    });
  }
}

test('a color of a control set on purpose is found', async ({ page }) => {
  await inTheme(page, 'light');
  await VIEWS['inspector']!(page);
  await page.addStyleTag({
    content: 'cx-class-inspector input { border-color: transparent !important; }',
  });
  const { failed } = await measure(page);
  expect(failed.map(({ selector }) => keyOf(selector)).join()).toContain('input');
});
