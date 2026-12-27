// Runs the browser tests with the browsers that can be started (browsers.mjs). Arguments go to
// `playwright test`.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as playwright from '@playwright/test';
import { checkBrowsers, LEFT_OUT } from './browsers.mjs';

const { failed, leftOut, messages } = await checkBrowsers(async (name) => {
  const browser = await playwright[name].launch();
  try {
    await browser.newPage();
  } finally {
    await browser.close();
  }
}, !!process.env['CI']);
for (const message of messages) console.error(message);
if (failed) process.exit(1);

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const { status } = spawnSync(
  process.execPath,
  [cli, 'test', '-c', import.meta.dirname, ...process.argv.slice(2)],
  { stdio: 'inherit', env: { ...process.env, [LEFT_OUT]: leftOut.join(',') } },
);
// Once more after the list of the tests, where it is not missed.
if (leftOut.length > 0) {
  console.error(`\nLeft out, as they cannot be started: ${leftOut.join(', ')} (see above).`);
}
process.exit(status ?? 1);
