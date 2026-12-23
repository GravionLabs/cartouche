// What the events of the clipboard and Mod+D take from a use case diagram and put into it.
import {
  copyUseCaseElements,
  layoutUseCaseDiagram,
  parseUseCaseDiagram,
  pasteUseCaseElements,
  serializeUseCaseDiagram,
  type UseCaseDiagram,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf, countText } from '../diagram-clipboard';

export const { copyText, duplicate, pasteText } = clipboardOf<UseCaseDiagram>({
  copy: copyUseCaseElements,
  add: pasteUseCaseElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  whatOf: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return countText(
      [count('system'), 'system', 'systems'],
      [count('actor'), 'actor', 'actors'],
      [count('use-case'), 'use case', 'use cases'],
    );
  },
  serialize: serializeUseCaseDiagram,
  parse: parseUseCaseDiagram,
  layout: (model) => layoutUseCaseDiagram(model).elements,
});
