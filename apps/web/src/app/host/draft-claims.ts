// Which window has which draft. The windows of a browser share one storage.

import type { DraftStorage } from '@gravionlabs/cartouche-editor';

type Claims = Pick<DraftStorage, 'claim' | 'release'>;

/** How long another window has to say that a draft is its own, in milliseconds. */
export const CLAIM_WAIT = 500;

const NAME = 'cartouche-draft';

/**
 * With the Web Locks API a lock stands for each draft of a window; the browser drops it when the
 * window is closed or has crashed. Pages served without TLS have no locks: there the windows ask
 * each other.
 */
export function draftClaims(document: Document): Claims {
  const view = document.defaultView;
  if (view?.navigator.locks) return locked(view.navigator.locks);
  if (view?.BroadcastChannel) return asked(new view.BroadcastChannel(NAME));
  return { claim: async () => true, release: () => {} };
}

function locked(locks: LockManager): Claims {
  /** By the id of the draft; resolves to how to let go, or `null` when another window has it. */
  const claims = new Map<string, Promise<(() => void) | null>>();
  const request = (id: string) =>
    new Promise<(() => void) | null>((resolve, reject) => {
      locks
        .request(`${NAME}:${id}`, { ifAvailable: true }, (lock) => {
          if (!lock) return resolve(null);
          // The lock is held for as long as this promise is pending.
          return new Promise<void>((release) => resolve(release));
        })
        .catch(reject);
    });
  return {
    claim: async (id) => {
      let claim = claims.get(id);
      if (!claim) claims.set(id, (claim = request(id)));
      const held = (await claim) !== null;
      // Asked again later: the other window may be gone by then.
      if (!held) claims.delete(id);
      return held;
    },
    release: (id) => {
      const claim = claims.get(id);
      claims.delete(id);
      void claim?.then((release) => release?.());
    },
  };
}

interface Message {
  readonly type: 'claim' | 'taken';
  readonly id: string;
  /** Of the question: the lower one wins when two windows ask at once. */
  readonly token: number;
}

function asked(channel: BroadcastChannel): Claims {
  const mine = new Set<string>();
  const asking = new Map<string, { readonly token: number; lost(): void }>();
  channel.addEventListener('message', ({ data }: MessageEvent<Message>) => {
    const { type, id, token } = data;
    const own = asking.get(id);
    if (type === 'taken') {
      if (own?.token === token) own.lost();
    } else if (mine.has(id) || (own && own.token < token)) {
      channel.postMessage({ type: 'taken', id, token } satisfies Message);
    } else if (own && token < own.token) {
      // The other window may have started after this one asked, so it cannot say no itself.
      own.lost();
    }
  });
  return {
    claim: (id) => {
      if (mine.has(id)) return Promise.resolve(true);
      const token = Math.random();
      return new Promise((resolve) => {
        const done = (held: boolean) => {
          clearTimeout(timer);
          asking.delete(id);
          if (held) mine.add(id);
          resolve(held);
        };
        const timer = setTimeout(() => done(true), CLAIM_WAIT);
        asking.set(id, { token, lost: () => done(false) });
        channel.postMessage({ type: 'claim', id, token } satisfies Message);
      });
    },
    release: (id) => void mine.delete(id),
  };
}
