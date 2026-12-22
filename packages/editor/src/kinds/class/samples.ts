// The samples of class diagrams, from `samples/` at the top of the repository. Name and description
// repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its own.
import type { DiagramSample } from '../../documents/editor-kind';

export const CLASS_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'layered-orders',
    name: 'Layered orders',
    description: 'An order with its lines, a use case and a repository contract, in two layers.',
    load: () =>
      import('../../../../../samples/layered-orders.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'observer',
    name: 'Observer',
    description: 'A subject tells the observers that subscribed to it when its state changes.',
    load: () =>
      import('../../../../../samples/observer.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'strategy',
    name: 'Strategy',
    description: 'A checkout calculates the shipping cost with a rule that can be exchanged.',
    load: () =>
      import('../../../../../samples/strategy.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
  {
    id: 'composite',
    name: 'Composite',
    description: 'Files and folders are treated alike, and a folder holds more of both.',
    load: () =>
      import('../../../../../samples/composite.uml.yaml', { with: { loader: 'text' } }).then(
        (m) => m.default,
      ),
  },
];
