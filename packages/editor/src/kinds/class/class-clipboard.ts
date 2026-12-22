// What the events of the clipboard and Mod+D take from a class diagram and put into it.
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { DiagramFormatError } from '@gravionlabs/cartouche-format/errors';
import {
  type ClassDiagram,
  copyClassElements,
  layoutClassDiagram,
  parseClassDiagram,
  pasteClassElements,
  serializeClassDiagram,
} from '@gravionlabs/cartouche-uml';
import type { DocumentStore } from '../../documents/document-store';

/** The text a diagram of Cartouche starts its top level with, in YAML or in JSON. */
const OF_CARTOUCHE = /^(?:\{\s*)?["']?kind["']?\s*:\s*["']?[a-z]+-diagram\b/m;

/** How the notice of a rejected paste starts; the next paste that works takes it away. */
const NOT_PASTED = 'Nothing was pasted.';

export interface Copied {
  /** A class diagram in YAML, with the selection only. */
  readonly text: string;
  /** The ids of the classes and packages in it. */
  readonly ids: readonly string[];
  /** E.g. `2 classes`. */
  readonly what: string;
}

/** The selected classes and packages as text; `undefined` when none are selected. */
export function copyText(diagram: ClassDiagram, ids: readonly string[]): Copied | undefined {
  const copy = copyClassElements(diagram, ids);
  if (!copy) return undefined;
  return {
    text: serializeClassDiagram(copy),
    ids: [...copy.packages, ...copy.classes].map((element) => element.id),
    what: countText(copy),
  };
}

export interface Pasted {
  readonly ids: readonly string[];
  /** The area of the added classes and packages. */
  readonly area: Rect;
  /** E.g. `2 classes`. */
  readonly what: string;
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
  const rects = ids.flatMap((id) => elements.get(id) ?? []);
  if (rects.length === 0) return undefined;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    ids,
    area: {
      x,
      y,
      width: Math.max(...rects.map((r) => r.x + r.width)) - x,
      height: Math.max(...rects.map((r) => r.y + r.height)) - y,
    },
    what: countText(copy),
  };
}

export function duplicate(
  store: DocumentStore<ClassDiagram>,
  ids: readonly string[],
): Pasted | undefined {
  const copy = copyClassElements(store.model(), ids);
  return copy && paste(store, copy);
}

/**
 * Pastes a class diagram given as text. Other text changes nothing, and only text that looks like a
 * diagram of Cartouche says why.
 */
export function pasteText(
  store: DocumentStore<ClassDiagram>,
  text: string,
  middle: Point,
): Pasted | undefined {
  let copy: ClassDiagram;
  try {
    copy = parseClassDiagram(text);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    if (OF_CARTOUCHE.test(text)) store.setNotice(`${NOT_PASTED} ${error.message}`);
    return undefined;
  }
  const pasted = paste(store, copy, middle);
  if (pasted && store.notice()?.startsWith(NOT_PASTED)) store.setNotice(null);
  return pasted;
}

/** E.g. `1 class and 2 packages`. */
function countText({ classes, packages }: ClassDiagram): string {
  return [
    classes.length && `${classes.length} ${classes.length === 1 ? 'class' : 'classes'}`,
    packages.length && `${packages.length} ${packages.length === 1 ? 'package' : 'packages'}`,
  ]
    .filter(Boolean)
    .join(' and ');
}
