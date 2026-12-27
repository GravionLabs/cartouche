// The samples of C4 diagrams, from `samples/` at the top of the repository: the context and the
// containers of the same system. Name and description repeat those of the file; `samples.spec.ts`
// compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const C4_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'ticketing-context',
    picture: pictureIn(pictures, 'ticketing-context'),
    name: 'Ticketing context',
    description: 'Who uses a shop for event tickets, and which other systems it talks to.',
    load: () =>
      import('../../../../../samples/ticketing-context.c4.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'ticketing-containers',
    picture: pictureIn(pictures, 'ticketing-containers'),
    name: 'Ticketing containers',
    description: 'The applications and data stores a shop for event tickets consists of.',
    load: () =>
      import('../../../../../samples/ticketing-containers.c4.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
