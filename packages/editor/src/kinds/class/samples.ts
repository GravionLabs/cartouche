// The samples of class diagrams, from `samples/` at the top of the repository. Name and description
// repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const CLASS_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'layered-orders',
    picture: pictureIn(pictures, 'layered-orders'),
    name: 'Layered orders',
    description: 'An order with its lines, a use case and a repository contract, in two layers.',
    load: () =>
      import('../../../../../samples/layered-orders.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'observer',
    picture: pictureIn(pictures, 'observer'),
    name: 'Observer',
    description: 'A subject tells the observers that subscribed to it when its state changes.',
    load: () =>
      import('../../../../../samples/observer.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'strategy',
    picture: pictureIn(pictures, 'strategy'),
    name: 'Strategy',
    description: 'A checkout calculates the shipping cost with a rule that can be exchanged.',
    load: () =>
      import('../../../../../samples/strategy.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'composite',
    picture: pictureIn(pictures, 'composite'),
    name: 'Composite',
    description: 'Files and folders are treated alike, and a folder holds more of both.',
    load: () =>
      import('../../../../../samples/composite.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'state',
    picture: pictureIn(pictures, 'state'),
    name: 'State pattern',
    description:
      'A document behaves differently in each state, and every state decides which one comes next.',
    load: () =>
      import('../../../../../samples/state.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'repository-unit-of-work',
    picture: pictureIn(pictures, 'repository-unit-of-work'),
    name: 'Repository and unit of work',
    description:
      'A service works with repositories, and a unit of work saves all their changes in one transaction.',
    load: () =>
      import('../../../../../samples/repository-unit-of-work.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'shop-domain',
    picture: pictureIn(pictures, 'shop-domain'),
    name: 'Shop domain',
    description: 'The domain of an online shop in five packages, with its enumerations.',
    load: () =>
      import('../../../../../samples/shop-domain.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'ordering-packages',
    picture: pictureIn(pictures, 'ordering-packages'),
    name: 'Ordering packages',
    description:
      'The core of an order service with its packages inside one another, and the adapters outside of it.',
    load: () =>
      import('../../../../../samples/ordering-packages.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'payment-notes',
    picture: pictureIn(pictures, 'payment-notes'),
    name: 'Payment with notes and frames',
    description:
      'A checkout pays through a provider that can be exchanged, with notes and frames that explain it.',
    load: () =>
      import('../../../../../samples/payment-notes.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
