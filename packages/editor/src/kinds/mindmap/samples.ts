// The samples of mind maps, from `samples/` at the top of the repository. Name and description repeat
// those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const MINDMAP_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'product-launch',
    picture: pictureIn(pictures, 'product-launch'),
    name: 'Product launch',
    description: 'What has to be done before a new app goes public.',
    load: () =>
      import('../../../../../samples/product-launch.mindmap.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'study-plan',
    picture: pictureIn(pictures, 'study-plan'),
    name: 'Study plan',
    description: 'How to prepare for an exam in software design.',
    load: () =>
      import('../../../../../samples/study-plan.mindmap.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
