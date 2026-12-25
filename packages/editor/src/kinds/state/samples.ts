// The samples of state diagrams, from `samples/` at the top of the repository. Name and description
// repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const STATE_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'order-lifecycle',
    picture: pictureIn(pictures, 'order-lifecycle'),
    name: 'Order lifecycle',
    description: 'An order is paid, shipped and delivered, or given up before it leaves.',
    load: () =>
      import('../../../../../samples/order-lifecycle.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'door-lock',
    picture: pictureIn(pictures, 'door-lock'),
    name: 'Door with a lock',
    description:
      'A door with a code lock opens only while it is unlocked, and raises an alarm after three wrong codes.',
    load: () =>
      import('../../../../../samples/door-lock.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'media-player',
    picture: pictureIn(pictures, 'media-player'),
    name: 'Media player',
    description:
      'A player that is switched on is stopped or has a track, which plays or is paused.',
    load: () =>
      import('../../../../../samples/media-player.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
