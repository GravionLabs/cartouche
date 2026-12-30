// The samples of data flow diagrams, from `samples/` at the top of the repository: one with trust
// boundaries in one another, one with a single boundary. Name and description repeat those of the
// file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const DFD_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'checkout-data-flow',
    picture: pictureIn(pictures, 'checkout-data-flow'),
    name: 'Checkout data flow',
    description:
      'Where the data of an order goes, from the shopper to the database and the payment provider.',
    load: () =>
      import('../../../../../samples/checkout-data-flow.dfd.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'password-reset',
    picture: pictureIn(pictures, 'password-reset'),
    name: 'Password reset',
    description: 'How a user who forgot their password gets a link to set a new one.',
    load: () =>
      import('../../../../../samples/password-reset.dfd.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
