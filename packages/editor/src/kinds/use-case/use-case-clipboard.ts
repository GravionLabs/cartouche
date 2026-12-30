// What the events of the clipboard and Mod+D take from a use case diagram and put into it.
import {
  copyUseCaseElements,
  pasteUseCaseElements,
  type UseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
import { clipboardOf } from '../diagram-clipboard';

export const USE_CASE_CLIPBOARD = clipboardOf<UseCaseDiagram>({
  kind: useCaseDiagramKind,
  copy: copyUseCaseElements,
  add: pasteUseCaseElements,
  idsOf: (copy) => copy.elements.map((element) => element.id),
  counted: ({ elements }) => {
    const count = (type: string) => elements.filter((e) => e.type === type).length;
    return [
      [count('system'), 'system', 'systems'],
      [count('actor'), 'actor', 'actors'],
      [count('use-case'), 'use case', 'use cases'],
    ];
  },
});
