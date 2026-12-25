// The samples of entity-relationship diagrams, from `samples/` at the top of the repository. Name and
// description repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const ER_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'shop',
    picture: pictureIn(pictures, 'shop'),
    name: 'Shop',
    description: 'Customers place orders of products, which are paid and shipped to an address.',
    load: () =>
      import('../../../../../samples/shop.er.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'blog',
    picture: pictureIn(pictures, 'blog'),
    name: 'Blog',
    description: 'Authors write posts, which are tagged and commented on.',
    load: () =>
      import('../../../../../samples/blog.er.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'library',
    picture: pictureIn(pictures, 'library'),
    name: 'Library',
    description: 'A library lends copies of books to its members and takes reservations and fines.',
    load: () =>
      import('../../../../../samples/library.er.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
