// The samples of sequence diagrams, from `samples/` at the top of the repository. Name and description
// repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const SEQUENCE_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'sign-in',
    picture: pictureIn(pictures, 'sign-in'),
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
    picture: pictureIn(pictures, 'cache-aside'),
    name: 'Cache-aside',
    description: 'A service reads through its cache and fills it from the database after a miss.',
    load: () =>
      import('../../../../../samples/cache-aside.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'publish-subscribe',
    picture: pictureIn(pictures, 'publish-subscribe'),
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
    picture: pictureIn(pictures, 'retry'),
    name: 'Retry with backoff',
    description: 'A client repeats a call that failed and waits longer before each new attempt.',
    load: () =>
      import('../../../../../samples/retry.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'oauth-code-flow',
    picture: pictureIn(pictures, 'oauth-code-flow'),
    name: 'OAuth 2.0 authorization code flow',
    description: 'An application gets an access token for a user without ever seeing the password.',
    load: () =>
      import('../../../../../samples/oauth-code-flow.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'saga-compensation',
    picture: pictureIn(pictures, 'saga-compensation'),
    name: 'Saga with compensation',
    description:
      'An orchestrator runs the steps of an order and undoes the finished ones when a later step fails.',
    load: () =>
      import('../../../../../samples/saga-compensation.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'shop-checkout',
    picture: pictureIn(pictures, 'shop-checkout'),
    name: 'Checkout',
    description:
      'A customer pays for a cart, with the stock reserved in a critical region and the payment described elsewhere.',
    load: () =>
      import('../../../../../samples/shop-checkout.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
