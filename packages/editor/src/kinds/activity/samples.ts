// The samples of activity diagrams, from `samples/` at the top of the repository. Name and
// description repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its
// own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const ACTIVITY_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'order-fulfillment',
    picture: pictureIn(pictures, 'order-fulfillment'),
    name: 'Order fulfillment',
    description:
      'An order goes from receipt to delivery, while it is packed and billed at the same time.',
    load: () =>
      import('../../../../../samples/order-fulfillment.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'sign-in-retry',
    picture: pictureIn(pictures, 'sign-in-retry'),
    name: 'Sign-in with retry',
    description:
      'A wrong password leads back to the form, until the account is locked after the third attempt.',
    load: () =>
      import('../../../../../samples/sign-in-retry.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'change-review',
    picture: pictureIn(pictures, 'change-review'),
    name: 'Review of a change',
    description: 'A change is merged only after its checks pass and a reviewer approves it.',
    load: () =>
      import('../../../../../samples/change-review.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'order-return',
    picture: pictureIn(pictures, 'order-return'),
    name: 'Return of an order',
    description:
      'A customer sends goods back, and support, the warehouse and accounting each do their part.',
    load: () =>
      import('../../../../../samples/order-return.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
