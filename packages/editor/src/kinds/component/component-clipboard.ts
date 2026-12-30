// What the events of the clipboard and Mod+D take from a component diagram and put into it.
import {
  type ComponentDiagram,
  componentDiagramKind,
  copyComponentElements,
  pasteComponentElements,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf } from '../diagram-clipboard';

export const COMPONENT_CLIPBOARD = clipboardOf<ComponentDiagram>({
  kind: componentDiagramKind,
  copy: copyComponentElements,
  add: pasteComponentElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  counted: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return [
      [count('package'), 'package', 'packages'],
      [count('component'), 'component', 'components'],
      [count('interface'), 'interface', 'interfaces'],
    ];
  },
});
