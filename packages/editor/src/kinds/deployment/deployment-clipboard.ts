// What the events of the clipboard and Mod+D take from a deployment diagram and put into it.
import {
  copyDeploymentElements,
  type DeploymentDiagram,
  deploymentDiagramViewKind,
  pasteDeploymentElements,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf } from '../diagram-clipboard';

export const DEPLOYMENT_CLIPBOARD = clipboardOf<DeploymentDiagram>({
  kind: deploymentDiagramViewKind,
  copy: copyDeploymentElements,
  add: pasteDeploymentElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  counted: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return [
      [count('node'), 'node', 'nodes'],
      [count('artifact'), 'artifact', 'artifacts'],
    ];
  },
});
