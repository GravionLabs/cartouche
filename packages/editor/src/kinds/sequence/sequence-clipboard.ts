// What the events of the clipboard and Mod+D take from a sequence diagram and put into it.
import {
  copySequenceElements,
  isFragment,
  layoutSequenceDiagram,
  parseSequenceDiagram,
  pasteSequenceElements,
  type SequenceDiagram,
  serializeSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import type { DocumentStore } from '../../documents/document-store';
import {
  type Copied,
  countText,
  type Pasted,
  pasteDiagramText,
  unionOf,
} from '../diagram-clipboard';

/** The selection as text; `undefined` when there is nothing to copy. */
export function copyText(diagram: SequenceDiagram, ids: readonly string[]): Copied | undefined {
  const copy = copySequenceElements(diagram, ids);
  // The ids stay those of the selection: that of a fragment holds for this diagram only.
  return copy && { text: serializeSequenceDiagram(copy), ids, what: whatOf(copy) };
}

/** One undo step; `undefined` when nothing was added. */
function paste(
  store: DocumentStore<SequenceDiagram>,
  copy: SequenceDiagram,
  selected: readonly string[],
): Pasted | undefined {
  let ids: readonly string[] = [];
  store.apply((model) => {
    const result = pasteSequenceElements(model, copy, selected);
    ids = result.ids;
    return result.diagram;
  });
  const { elements } = layoutSequenceDiagram(store.model());
  const area = unionOf(ids.flatMap((id) => elements.get(id) ?? []));
  return area && { ids, area, what: whatOf(copy) };
}

/** The copies go behind the originals. */
export function duplicate(
  store: DocumentStore<SequenceDiagram>,
  ids: readonly string[],
): Pasted | undefined {
  const copy = copySequenceElements(store.model(), ids);
  return copy && paste(store, copy, ids);
}

export function pasteText(
  store: DocumentStore<SequenceDiagram>,
  text: string,
  selected: readonly string[],
): Pasted | undefined {
  return pasteDiagramText(store, text, parseSequenceDiagram, (copy) =>
    paste(store, copy, selected),
  );
}

/** E.g. `2 messages and 1 fragment`; participants only when nothing else was copied. */
function whatOf({ participants, messages }: SequenceDiagram): string {
  const fragments = messages.filter(isFragment).length;
  return countText(
    [messages.length - fragments, 'message', 'messages'],
    [fragments, 'fragment', 'fragments'],
    [messages.length === 0 ? participants.length : 0, 'participant', 'participants'],
  );
}
