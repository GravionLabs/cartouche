import { describe, expect, it } from 'vitest';
import { checkBrowsers } from './e2e/browsers.mjs';

const without =
  (...missing) =>
  async (name) => {
    if (missing.includes(name)) throw new Error(`no ${name} here`);
  };

describe('the browsers of the browser tests', () => {
  it('starts all three and leaves none out', async () => {
    const started = [];
    const result = await checkBrowsers(async (name) => void started.push(name), true);

    expect(started).toEqual(['chromium', 'firefox', 'webkit']);
    expect(result).toEqual({ failed: false, leftOut: [], messages: [] });
  });

  it('fails in CI for each browser that cannot be started and leaves none out', async () => {
    const result = await checkBrowsers(without('firefox', 'webkit'), true);

    expect(result.failed).toBe(true);
    expect(result.leftOut).toEqual([]);
    expect(result.messages.join()).toContain('no firefox here');
    expect(result.messages.join()).toContain('playwright install --with-deps webkit');
  });

  it('leaves Firefox and WebKit out on a machine and says how to install them', async () => {
    const result = await checkBrowsers(without('firefox', 'webkit'), false);

    expect(result.failed).toBe(false);
    expect(result.leftOut).toEqual(['firefox', 'webkit']);
    expect(result.messages[0]).toContain('Left out: the browser tests in Firefox');
    expect(result.messages[0]).toContain('exec playwright install firefox');
    expect(result.messages[1]).toContain('Left out: the browser tests in WebKit');
    expect(result.messages[1]).toContain('exec playwright install webkit');
  });

  it('fails without Chromium, also on a machine', async () => {
    const result = await checkBrowsers(without('chromium'), false);

    expect(result.failed).toBe(true);
    expect(result.leftOut).toEqual([]);
    expect(result.messages[0]).toContain('exec playwright install chromium');
  });
});
