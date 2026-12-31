// The views of the app that the contrast check measures, each reached from the start of the app.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, openFile } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

async function openDiagram(page: Page): Promise<void> {
  await openFile(page, 'order-domain.uml.yaml', await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-class-canvas .name').first()).toBeVisible();
}

export const VIEWS: Record<string, (page: Page) => Promise<void>> = {
  start: async (page) => {
    await expect(page.locator('.samples button').first()).toBeVisible();
  },
  // A form: the inspector of a selected class.
  inspector: async (page) => {
    await openDiagram(page);
    await page.locator('cx-class-canvas .name').first().click();
    await expect(page.locator('cx-class-inspector input').first()).toBeVisible();
  },
  source: async (page) => {
    await openDiagram(page);
    await page
      .locator('hx-activity-bar[side="right"]')
      .getByRole('button', { name: /Source/ })
      .click();
    await expect(page.locator('cx-source-panel .cm-content')).toBeVisible();
  },
  settings: async (page) => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.locator('app-settings-page hx-settings-view')).toBeVisible();
  },
  'dialog of New': async (page) => {
    await page.locator('[data-file="new"]').first().click();
    await expect(page.locator('cx-new-dialog').getByRole('tab').first()).toBeVisible();
  },
  'dialog of the shortcuts': async (page) => {
    await openDiagram(page);
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toBeVisible();
  },
  'menu of the theme': async (page) => {
    await openDiagram(page);
    await page.locator('app-theme-menu > button').click();
    await expect(page.getByRole('menu')).toBeVisible();
  },
  'menu of the export': async (page) => {
    await openDiagram(page);
    await page.getByRole('button', { name: 'Export' }).click();
    await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible();
  },
};
