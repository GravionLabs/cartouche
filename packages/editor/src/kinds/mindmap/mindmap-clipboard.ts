// What the events of the clipboard and Mod+D take from a mind map and put into it: whole branches.
import {
  type Annotation,
  copiedAnnotations,
  framedIds,
  pastedAnnotations,
  type Rect,
} from '@gravionlabs/cartouche-format';
import {
  copyMindMapBranches,
  type MindMap,
  mindMapViewKind,
  parseMindMap,
  pasteMindMapBranches,
  serializeMindMap,
} from '@gravionlabs/cartouche-mindmap';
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
import { parentOf, topicCount } from './mindmap-changes';

/** By id, where the nodes are drawn, once those given are shown. */
export type Places = (ids: readonly string[]) => ReadonlyMap<string, Rect>;

const support = annotationsOf(mindMapViewKind);

/** E.g. `3 topics`: all in the branches of the copy, whose own root only holds them. */
const whatOf = (copy: MindMap, annotations: readonly Annotation[]): string =>
  countText([topicCount(copy) - 1, 'topic', 'topics'], ...countedAnnotations(annotations));

/** The branches of the selection with the notes and frames that go with them. */
function copyOf(model: MindMap, selected: readonly string[]): MindMap | undefined {
  const copy = copyMindMapBranches(model, selected);
  if (!copy) return undefined;
  const annotations = copiedAnnotations(support, model, {
    selected,
    // The root of the copy is new, and its id may be that of a topic that is not copied.
    taken: support.targets(copy).filter((id) => id !== copy.root.id),
    places: new Map(),
  });
  return annotations.length > 0 ? support.replace(copy, annotations) : copy;
}

/** The notes and frames of the copy added for the pasted topics; every note is placed automatically. */
const withAnnotations = (model: MindMap, copy: MindMap, idOf: ReadonlyMap<string, string>) =>
  pastedAnnotations(support, model, support.list(copy), { idOf, from: new Map(), to: new Map() });

export function copyText(model: MindMap, selected: readonly string[]): Copied | undefined {
  const copy = copyOf(model, framedIds(support, model, selected));
  if (!copy) return undefined;
  const annotations = support.list(copy);
  return {
    text: serializeMindMap(copy),
    ids: copy.root.children.map(({ id }) => id),
    annotations: annotations.map(({ id }) => id),
    selected,
    what: whatOf(copy, annotations),
  };
}

/** What was added: the tops of the branches, which get selected, and where they are. */
function pastedOf(
  places: Places,
  tops: readonly string[],
  all: readonly string[],
  what: string,
): Pasted | undefined {
  const elements = places(tops);
  const area = unionOf(all.flatMap((id) => elements.get(id) ?? []));
  return area && { ids: tops, area, what };
}

/** The branches of the text below the node, in one undo step; `undefined` when nothing was added. */
export function pasteText(
  store: DocumentStore<MindMap>,
  text: string,
  below: string | undefined,
  places: Places,
  announce: (message: string) => void,
): Pasted | undefined {
  return pasteDiagramText(store, text, parseMindMap, (copy) => {
    let ids: readonly string[] = [];
    let refused = false;
    let added: readonly Annotation[] = [];
    store.apply((model) => {
      const result = pasteMindMapBranches(model, copy, below);
      ids = result.ids;
      refused = ids.length === 0 && copy.root.children.length > 0;
      const annotated = withAnnotations(result.diagram, copy, result.idOf);
      added = annotated.added;
      return annotated.model;
    });
    if (refused) announce('Nothing was pasted: this branch is as deep as a file can hold');
    if (ids.length === 0) return undefined;
    const parent = below ?? store.model().root.id;
    const all = new Set(ids);
    const tops = ids.filter((id) => {
      const above = parentOf(store.model().root, id)!.id;
      return above === parent && all.has(id);
    });
    return pastedOf(places, tops, ids, whatOf(copy, added));
  });
}

/** A copy of each branch right after it, in one undo step. The central topic has no place for one. */
export function duplicate(
  store: DocumentStore<MindMap>,
  selected: readonly string[],
  places: Places,
): Pasted | undefined {
  const original = store.model();
  const copy = copyOf(
    original,
    framedIds(support, original, selected).filter((id) => id !== original.root.id),
  );
  if (!copy) return undefined;
  const tops: string[] = [];
  const idOf = new Map<string, string>();
  let added: readonly Annotation[] = [];
  store.apply((model) => {
    const next = copy.root.children.reduce((before, branch) => {
      const parent = parentOf(before.root, branch.id)!;
      const at = parent.children.findIndex(({ id }) => id === branch.id) + 1;
      const one = { ...copy, root: { ...copy.root, children: [branch] } };
      const result = pasteMindMapBranches(before, one, parent.id, at);
      if (result.ids.length > 0) tops.push(result.ids[0]!);
      for (const [id, own] of result.idOf) idOf.set(id, own);
      return result.diagram;
    }, model);
    const annotated = withAnnotations(next, copy, idOf);
    added = annotated.added;
    return annotated.model;
  });
  return pastedOf(places, tops, [...idOf.values()], whatOf(copy, added));
}
