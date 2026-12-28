// The browsers of the browser tests. All of them run in Chromium; the main path also runs in Firefox
// and WebKit (playwright.config.ts).

/** Names the browsers, comma separated, whose projects the config leaves out. */
export const LEFT_OUT = 'CARTOUCHE_E2E_LEFT_OUT';

export const BROWSERS = ['chromium', 'firefox', 'webkit'];

/** Every other browser can be left out; without this one there is nothing to run. */
const NEEDED = 'chromium';

const NAMES = { chromium: 'Chromium', firefox: 'Firefox', webkit: 'WebKit' };

const install = (name) =>
  `  pnpm --filter @gravionlabs/cartouche-web exec playwright install ${name}\n` +
  `On Linux, \`playwright install --with-deps ${name}\` also installs the system libraries it needs.`;

/**
 * Starts each browser with `start` and says what becomes of one that cannot be started: it stops
 * the run (`failed`) when it is Chromium or in CI, and is left out (`leftOut`) otherwise.
 */
export async function checkBrowsers(start, ci) {
  const leftOut = [];
  const messages = [];
  let failed = false;
  for (const name of BROWSERS) {
    try {
      await start(name);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (ci || name === NEEDED) {
        failed = true;
        messages.push(`${reason}

The browser tests need the ${NAMES[name]} of Playwright, and it cannot be started. Install it with:

${install(name)}
`);
      } else {
        leftOut.push(name);
        messages.push(`${reason}

Left out: the browser tests in ${NAMES[name]}, which cannot be started. Install it with:

${install(name)}
`);
      }
    }
  }
  return { failed, leftOut, messages };
}
