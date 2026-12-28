import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { startVsCode } from './vscode';

/** The folders of the VS Codes that were started and not removed. */
const folders = () => readdirSync(tmpdir()).filter((name) => name.startsWith('cartouche-vscode-'));

test('a start that fails leaves no folder, and fails with its own error', async () => {
  const before = folders();
  await expect(startVsCode('missing.uml.yaml')).rejects.toThrow('missing.uml.yaml');
  expect(folders()).toEqual(before);
});
