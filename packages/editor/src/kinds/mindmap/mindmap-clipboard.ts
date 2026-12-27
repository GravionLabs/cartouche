// What the events of the clipboard and Mod+D take from a mind map and put into it: whole branches.
import type { Rect } from '@gravionlabs/cartouche-format';
import {
  copyMindMapBranches,
  type MindMap,
  parseMindMap,
  pasteMindMapBranches,
  serializeMindMap,
} from '@gravionlabs/cartouche-mindmap';
import type { DocumentStore } from '../../documents/document-store';
import {
  type Copied,
  countText,
  type Pasted,
  pasteDiagramText,
  unionOf,
} from '../diagram-clipboard';
import { parentOf, topicCount } from './mindmap-changes';

/** By id, where the nodes are drawn, once those given are shown. */
export type Places = (ids: readonly string[]) => ReadonlyMap<string, Rect>;

/** E.g. `3 topics`: all in the branches of the copy, whose own root only holds them. */
const whatOf = (copy: MindMap): string => countText([topicCount(copy) - 1, 'topic', 'topics']);

export function copyText(model: MindMap, ids: readonly string[]): Copied | undefined {
  const copy = copyMindMapBranches(model, ids);
  return (
    copy && {
      text: serializeMindMap(copy),
      ids: copy.root.children.map(({ id }) => id),
      what: whatOf(copy),
    }
  );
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
    store.apply((model) => {
      const result = pasteMindMapBranches(model, copy, below);
      ids = result.ids;
      refused = ids.length === 0 && copy.root.children.length > 0;
      return result.diagram;
    });
    if (refused) announce('Nothing was pasted: this branch is as deep as a file can hold');
    if (ids.length === 0) return undefined;
    const parent = below ?? store.model().root.id;
    const added = new Set(ids);
    const tops = ids.filter((id) => {
      const above = parentOf(store.model().root, id)!.id;
      return above === parent && added.has(id);
    });
    return pastedOf(places, tops, ids, whatOf(copy));
  });
}

/** A copy of each branch right after it, in one undo step. The central topic has no place for one. */
export function duplicate(
  store: DocumentStore<MindMap>,
  selected: readonly string[],
  places: Places,
): Pasted | undefined {
  const original = store.model();
  const copy = copyMindMapBranches(
    original,
    selected.filter((id) => id !== original.root.id),
  );
  if (!copy) return undefined;
  const tops: string[] = [];
  const all: string[] = [];
  store.apply((model) =>
    copy.root.children.reduce((before, branch) => {
      const parent = parentOf(before.root, branch.id)!;
      const at = parent.children.findIndex(({ id }) => id === branch.id) + 1;
      const one = { ...copy, root: { ...copy.root, children: [branch] } };
      const result = pasteMindMapBranches(before, one, parent.id, at);
      if (result.ids.length > 0) tops.push(result.ids[0]!);
      all.push(...result.ids);
      return result.diagram;
    }, model),
  );
  return pastedOf(places, tops, all, whatOf(copy));
}
