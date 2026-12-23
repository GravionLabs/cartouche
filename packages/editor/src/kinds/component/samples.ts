// The samples of component diagrams, from `samples/` at the top of the repository. Name and
// description repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its
// own.
import type { DiagramSample } from '../../documents/editor-kind';

export const COMPONENT_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'web-shop-services',
    name: 'Web shop services',
    description:
      'A web shop with a storefront, its services, their database and an outside payment provider.',
    load: () =>
      import('../../../../../samples/web-shop-services.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'layered-application',
    name: 'Layered application',
    description:
      'Presentation, business and data layers as packages, where each layer uses only the one below it.',
    load: () =>
      import('../../../../../samples/layered-application.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'order-service-parts',
    name: 'Parts of an order service',
    description:
      'A component with the parts inside it, and the interfaces it provides and requires at its border.',
    load: () =>
      import('../../../../../samples/order-service-parts.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
