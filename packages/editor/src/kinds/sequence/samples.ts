// The samples of sequence diagrams, from `samples/` at the top of the repository. Name and description
// repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';

export const SEQUENCE_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'sign-in',
    name: 'Sign in',
    description:
      'A user signs in; the password is checked and a session is created, or the attempt is refused.',
    load: () =>
      import('../../../../../samples/sign-in.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'cache-aside',
    name: 'Cache-aside',
    description: 'A service reads through its cache and fills it from the database after a miss.',
    load: () =>
      import('../../../../../samples/cache-aside.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'publish-subscribe',
    name: 'Publish and subscribe',
    description:
      'A publisher hands an event to a broker, which delivers it to all subscribers at once.',
    load: () =>
      import('../../../../../samples/publish-subscribe.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'retry',
    name: 'Retry with backoff',
    description: 'A client repeats a call that failed and waits longer before each new attempt.',
    load: () =>
      import('../../../../../samples/retry.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
