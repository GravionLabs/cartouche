// Fails early, and says what to do, when the browser of the tests cannot be started.
import { chromium } from '@playwright/test';

try {
  const browser = await chromium.launch();
  await browser.close();
} catch (error) {
  console.error(`${error instanceof Error ? error.message : String(error)}

The browser tests need the Chromium of Playwright, and it cannot be started. Install it with:

  pnpm --filter @gravionlabs/cartouche-web exec playwright install chromium

On Linux, \`playwright install --with-deps chromium\` also installs the system libraries it needs.
`);
  process.exit(1);
}
