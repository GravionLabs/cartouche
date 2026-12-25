// The samples of use case diagrams, from `samples/` at the top of the repository. Name and
// description repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its
// own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const USE_CASE_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'web-shop-use-cases',
    picture: pictureIn(pictures, 'web-shop-use-cases'),
    name: 'Web shop use cases',
    description: 'What a customer and a clerk do with a web shop.',
    load: () =>
      import('../../../../../samples/web-shop-use-cases.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'library-lending',
    picture: pictureIn(pictures, 'library-lending'),
    name: 'Library lending',
    description:
      'A library that lends books, with the national catalog as an actor that is a system.',
    load: () =>
      import('../../../../../samples/library-lending.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'online-banking',
    picture: pictureIn(pictures, 'online-banking'),
    name: 'Online banking',
    description:
      'Paying a bill with include and extend, and a business customer as a special customer.',
    load: () =>
      import('../../../../../samples/online-banking.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
