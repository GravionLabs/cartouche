// What the events of the clipboard and Mod+D take from a component diagram and put into it.
import {
  type ComponentDiagram,
  copyComponentElements,
  layoutComponentDiagram,
  parseComponentDiagram,
  pasteComponentElements,
  serializeComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<ComponentDiagram>({
  copy: copyComponentElements,
  add: pasteComponentElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  whatOf: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return countText(
      [count('package'), 'package', 'packages'],
      [count('component'), 'component', 'components'],
      [count('interface'), 'interface', 'interfaces'],
    );
  },
  serialize: serializeComponentDiagram,
  parse: parseComponentDiagram,
  layout: (model) => layoutComponentDiagram(model).elements,
});
