// The samples of deployment diagrams, from `samples/` at the top of the repository. Name and
// description repeat those of the file; `samples.spec.ts` compares them. Each text is a chunk of its
// own.
import type { DiagramSample } from '../../documents/editor-kind';
import { pictureIn } from '../sample-picture';

const pictures = () => import('./pictures.json');

export const DEPLOYMENT_SAMPLES: readonly DiagramSample[] = [
  {
    id: 'web-app-servers',
    picture: pictureIn(pictures, 'web-app-servers'),
    name: 'Web app on servers',
    description:
      'A web application on an application server, behind a web server, with its database on a server of its own.',
    load: () =>
      import('../../../../../samples/web-app-servers.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'cluster-services',
    picture: pictureIn(pictures, 'cluster-services'),
    name: 'Services on a cluster',
    description:
      'Services in containers on a Kubernetes cluster, with a message broker and a managed database outside of it.',
    load: () =>
      import('../../../../../samples/cluster-services.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
  {
    id: 'device-cloud',
    picture: pictureIn(pictures, 'device-cloud'),
    name: 'Device and cloud backend',
    description: 'A sensor device that sends its readings to a cloud backend, which a phone reads.',
    load: () =>
      import('../../../../../samples/device-cloud.uml.yaml', {
        with: { loader: 'text' },
      }).then((m) => m.default),
  },
];
