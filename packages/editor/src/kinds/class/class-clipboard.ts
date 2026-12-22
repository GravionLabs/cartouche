// What the events of the clipboard and Mod+D take from a class diagram and put into it.
import type { Point } from '@gravionlabs/cartouche-format';
import {
  type ClassDiagram,
  copyClassElements,
  layoutClassDiagram,
  parseClassDiagram,
  pasteClassElements,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import type { DocumentStore } from '../../documents/document-store';
import {
  type Copied,
  countText,
  type Pasted,
  pasteDiagramText,
  unionOf,
} from '../diagram-clipboard';

/** The selected classes and packages as text; `undefined` when none are selected. */
export function copyText(diagram: ClassDiagram, ids: readonly string[]): Copied | undefined {
  const copy = copyClassElements(diagram, ids);
  if (!copy) return undefined;
  return {
    text: serializeClassDiagram(copy),
    ids: [...copy.packages, ...copy.classes].map((element) => element.id),
    what: whatOf(copy),
  };
}

/** One undo step; `undefined` when nothing was added. */
function paste(
  store: DocumentStore<ClassDiagram>,
  copy: ClassDiagram,
  middle?: Point,
): Pasted | undefined {
  let ids: readonly string[] = [];
  store.apply((model) => {
    const result = pasteClassElements(model, copy, middle);
    ids = result.ids;
    return result.diagram;
  });
  const { elements } = layoutClassDiagram(store.model());
  const area = unionOf(ids.flatMap((id) => elements.get(id) ?? []));
  return area && { ids, area, what: whatOf(copy) };
}

export function duplicate(
  store: DocumentStore<ClassDiagram>,
  ids: readonly string[],
): Pasted | undefined {
  const copy = copyClassElements(store.model(), ids);
  return copy && paste(store, copy);
}

export function pasteText(
  store: DocumentStore<ClassDiagram>,
  text: string,
  middle: Point,
): Pasted | undefined {
  return pasteDiagramText(store, text, parseClassDiagram, (copy) => paste(store, copy, middle));
}

/** E.g. `1 class and 2 packages`. */
function whatOf({ classes, packages }: ClassDiagram): string {
  return countText([classes.length, 'class', 'classes'], [packages.length, 'package', 'packages']);
}
