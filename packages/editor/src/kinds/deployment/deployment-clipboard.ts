// What the events of the clipboard and Mod+D take from a deployment diagram and put into it.
import {
  type DeploymentDiagram,
  copyDeploymentElements,
  layoutDeploymentDiagram,
  parseDeploymentDiagram,
  pasteDeploymentElements,
  serializeDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<DeploymentDiagram>({
  copy: copyDeploymentElements,
  add: pasteDeploymentElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  whatOf: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return countText(
      [count('node'), 'node', 'nodes'],
      [count('artifact'), 'artifact', 'artifacts'],
    );
  },
  serialize: serializeDeploymentDiagram,
  parse: parseDeploymentDiagram,
  layout: (model) => layoutDeploymentDiagram(model).elements,
});
