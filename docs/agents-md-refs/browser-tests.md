# Browser tests of the web app

`pnpm --filter @gravionlabs/cartouche-web e2e` runs the [browser tests](../../apps/web/e2e/) against the built app (`pnpm build` first), in Chromium, the main path also in Firefox and WebKit.

They need the Chromium, Firefox and WebKit of Playwright, once per machine and again after an update of Playwright: `pnpm --filter @gravionlabs/cartouche-web exec playwright install chromium firefox webkit`; on Linux, `--with-deps` after `install` also installs the system libraries they need. On a machine where Firefox or WebKit cannot be started, the tests run without it and say so; in CI they fail.
