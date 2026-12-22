import { CLAIM_WAIT, draftClaims } from './draft-claims';

/** A lock manager as far as the claims need one: held until the callback's promise settles. */
function lockManager(): LockManager {
  const held = new Set<string>();
  return {
    request: async (name: string, _options: unknown, use: (lock: unknown) => unknown) => {
      if (held.has(name)) return use(null);
      held.add(name);
      try {
        return await use({ name });
      } finally {
        held.delete(name);
      }
    },
  } as unknown as LockManager;
}

const windowWith = (view: object) => draftClaims({ defaultView: view } as unknown as Document);

describe.each([
  ['with locks', () => ({ navigator: { locks: lockManager() } })],
  ['without locks', () => ({ navigator: {}, BroadcastChannel })],
])('claims of drafts %s', (_how, view) => {
  it('gives a draft to one window until it lets go', async () => {
    const shared = view();
    const [first, second] = [windowWith(shared), windowWith(shared)];

    await expect(first.claim('a')).resolves.toBe(true);
    await expect(first.claim('a')).resolves.toBe(true);
    await expect(second.claim('a')).resolves.toBe(false);
    await expect(second.claim('b')).resolves.toBe(true);

    first.release('a');
    await new Promise((resolve) => setTimeout(resolve));
    await expect(second.claim('a')).resolves.toBe(true);
  });

  it('gives a draft two windows ask for at once to one of them', async () => {
    const shared = view();
    const claims = [windowWith(shared), windowWith(shared)].map((window) => window.claim('c'));

    expect((await Promise.all(claims)).filter(Boolean)).toHaveLength(1);
  });
});

describe('claims of drafts without locks', () => {
  it('waits only so long for another window', async () => {
    vi.useFakeTimers();
    const claim = windowWith({ navigator: {}, BroadcastChannel }).claim('alone');

    await vi.advanceTimersByTimeAsync(CLAIM_WAIT);

    await expect(claim).resolves.toBe(true);
    vi.useRealTimers();
  });

  it('gives a draft to the lower token of a window created while another asks', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValueOnce(0.9).mockReturnValueOnce(0.1);
    const view = { navigator: {}, BroadcastChannel };
    const first = windowWith(view).claim('late');
    await new Promise((resolve) => setTimeout(resolve, CLAIM_WAIT / 5));
    // It has not heard the question of the first window.
    const second = windowWith(view).claim('late');

    await expect(Promise.all([first, second])).resolves.toEqual([false, true]);
    random.mockRestore();
  });
});
