// Copy and paste in sequence diagrams with the real keys and the real clipboard of the browser.

import { expect, openFile, test } from './fixtures';

const SIGN_IN = `kind: sequence-diagram
version: 1
name: Sign in
participants:
  - { id: user, name: User, kind: actor }
  - { id: auth, name: Auth, kind: control }
messages:
  - { id: sign-in, from: user, to: auth, text: sign in, kind: sync }
  - { id: welcome, from: auth, to: user, text: welcome, kind: reply }
`;

const OTHER = `kind: sequence-diagram
version: 1
name: Other
participants:
  - { id: user, name: User, kind: actor }
messages: []
`;

test('copy messages from one tab and paste them into another', async ({ page }) => {
  await openFile(page, 'sign-in.uml.yaml', SIGN_IN);
  const canvas = page.locator('cx-sequence-canvas');
  const names = canvas.locator('.head .name');
  const texts = canvas.locator('.message .text');
  await expect(names).toHaveText(['User', 'Auth']);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(4);
  await page.keyboard.press('ControlOrMeta+c');

  await openFile(page, 'other.uml.yaml', OTHER);
  await expect(names).toHaveText(['User']);
  await page.keyboard.press('ControlOrMeta+v');

  await expect(names).toHaveText(['User', 'Auth']);
  await expect(texts).toHaveText(['sign in', 'welcome']);
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(3);

  await page.keyboard.press('ControlOrMeta+d');
  await expect(texts).toHaveText(['sign in', 'welcome', 'sign in', 'welcome']);
  await page.keyboard.press('ControlOrMeta+x');
  await expect(texts).toHaveText(['sign in', 'welcome']);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(texts).toHaveText(['sign in', 'welcome', 'sign in', 'welcome']);
});
