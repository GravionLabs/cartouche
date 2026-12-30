// What the events of the clipboard and Mod+D take from a sequence diagram and put into it.
import {
  type Annotation,
  copiedAnnotations,
  pastedAnnotations,
} from '@gravionlabs/cartouche-format';
import {
  copySequenceElements,
  framedSequenceIds,
  isFragment,
  layoutSequenceDiagram,
  parseSequenceDiagram,
  pasteSequenceElements,
  type SequenceDiagram,
  sequenceDiagramViewKind,
  serializeSequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import type { DocumentStore } from '../../documents/document-store';
import {
  annotationsOf,
  type Copied,
  countedAnnotations,
  countText,
  type Pasted,
  pasteDiagramText,
  unionOf,
} from '../diagram-clipboard';

const support = annotationsOf(sequenceDiagramViewKind);

/** The selection with the notes and frames that go with it; `ids` name what is copied. */
function copyOf(
  diagram: SequenceDiagram,
  selected: readonly string[],
): { copy: SequenceDiagram; ids: readonly string[] } | undefined {
  const ids = framedSequenceIds(diagram, selected);
  const copy = copySequenceElements(diagram, ids);
  if (!copy) return undefined;
  const annotations = copiedAnnotations(support, diagram, {
    selected,
    taken: support.targets(copy),
    places: new Map(),
  });
  return { copy: annotations.length > 0 ? support.replace(copy, annotations) : copy, ids };
}

/** The selection as text; `undefined` when there is nothing to copy. */
export function copyText(
  diagram: SequenceDiagram,
  selected: readonly string[],
): Copied | undefined {
  const copied = copyOf(diagram, selected);
  if (!copied) return undefined;
  // The ids stay those of the selection: that of a fragment holds for this diagram only.
  const { copy, ids } = copied;
  const annotations = support.list(copy);
  return {
    text: serializeSequenceDiagram(copy),
    ids,
    annotations: annotations.map(({ id }) => id),
    selected,
    what: whatOf(copy, annotations),
  };
}

/** One undo step; `undefined` when nothing was added. */
function paste(
  store: DocumentStore<SequenceDiagram>,
  copy: SequenceDiagram,
  selected: readonly string[],
): Pasted | undefined {
  let ids: readonly string[] = [];
  let what = '';
  store.apply((model) => {
    const result = pasteSequenceElements(model, copy, selected);
    // Every note is placed automatically.
    const { model: next, added } = pastedAnnotations(support, result.diagram, support.list(copy), {
      idOf: result.idOf,
      from: new Map(),
      to: new Map(),
    });
    ids = [...result.ids, ...added.map(({ id }) => id)];
    what = whatOf(copy, added);
    return next;
  });
  if (ids.length === 0) return undefined;
  const { elements } = layoutSequenceDiagram(store.model());
  const area = unionOf(ids.flatMap((id) => elements.get(id) ?? []));
  return area && { ids, area, what };
}

/** The copies go behind the originals. */
export function duplicate(
  store: DocumentStore<SequenceDiagram>,
  selected: readonly string[],
): Pasted | undefined {
  const copied = copyOf(store.model(), selected);
  return copied && paste(store, copied.copy, copied.ids);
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
function whatOf(
  { participants, messages }: SequenceDiagram,
  annotations: readonly Annotation[],
): string {
  const fragments = messages.filter(isFragment).length;
  return countText(
    [messages.length - fragments, 'message', 'messages'],
    [fragments, 'fragment', 'fragments'],
    [messages.length === 0 ? participants.length : 0, 'participant', 'participants'],
    ...countedAnnotations(annotations),
  );
}
