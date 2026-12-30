// The way of the clipboard, the same for every kind of diagram: the events of the page, Mod+D, what
// is told about them, and the reading of a pasted text. A kind says what it copies and pastes.
import {
  type Annotation,
  type AnnotationSupport,
  copiedAnnotations,
  cutAnnotations,
  type DiagramKind,
  framedIds,
  pastedAnnotations,
  type PastedPart,
  type Point,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { DiagramFormatError } from '@gravionlabs/cartouche-format/errors';
import type { DocumentStore } from '../documents/document-store';
import { isTextEntry, mayRun, OPEN_MODAL, type Shortcut, shortcutOf } from '../shortcuts/shortcuts';

/** The text a diagram of Cartouche starts its top level with, in YAML or in JSON. */
const OF_CARTOUCHE =
  /^(?:\{\s*)?["']?kind["']?\s*:\s*["']?(?:(?:[a-z]+-)+diagram|mindmap|flowchart)\b/m;

/** How the notice of a rejected paste starts; the next paste that works takes it away. */
const NOT_PASTED = 'Nothing was pasted.';

export interface Copied {
  /** A diagram in YAML, with the selection only. */
  readonly text: string;
  /** The ids of the elements in it. */
  readonly ids: readonly string[];
  /** The ids of the notes and frames in it. */
  readonly annotations: readonly string[];
  /** The selection it was made of. */
  readonly selected: readonly string[];
  /** E.g. `2 classes and 1 note`. */
  readonly what: string;
}

export interface Pasted {
  readonly ids: readonly string[];
  /** The area of the added elements. */
  readonly area: Rect;
  /** E.g. `2 classes`. */
  readonly what: string;
}

/** What a canvas gives the clipboard. */
export interface ClipboardCanvas {
  readonly document: Document;
  readonly element: HTMLElement;
  /** The document takes no change. */
  locked(): boolean;
  /** In the middle of something of its own, e.g. of a relation that is drawn. */
  busy(): boolean;
  /** The selection as text; `undefined` when there is nothing to copy. */
  copy(): Copied | undefined;
  /** Removes what was copied, in one undo step. Returns what to tell instead where it cannot. */
  cut(copied: Copied): string | void;
  paste(text: string): Pasted | undefined;
  duplicate(): Pasted | undefined;
  /** Selects what was added and brings it into view. */
  show(pasted: Pasted): void;
  announce(message: string): void;
}

export class DiagramClipboard {
  constructor(private readonly canvas: ClipboardCanvas) {}

  /** Whether the selection holds something to copy. */
  canCopy(): boolean {
    return !this.canvas.busy() && this.canvas.copy() !== undefined;
  }

  /** For the context menu, which has no event of the clipboard: `write` puts the text there. */
  async copyWith(write: (text: string) => Promise<void>): Promise<void> {
    const copied = await this.written(write);
    if (copied) this.canvas.announce(`Copied ${copied.what}`);
  }

  /** As {@link copyWith}; nothing is removed unless the text is on the clipboard. */
  async cutWith(write: (text: string) => Promise<void>): Promise<void> {
    if (this.canvas.locked()) return;
    const copied = await this.written(write);
    if (!copied || this.canvas.locked()) return;
    this.cutCopied(copied);
  }

  duplicate(): void {
    if (this.canvas.locked() || this.canvas.busy()) return;
    const pasted = this.canvas.duplicate();
    if (pasted) this.show(pasted, 'Duplicated');
  }

  pasteFrom(text: string): void {
    if (!text || this.canvas.locked() || this.canvas.busy()) return;
    const pasted = this.canvas.paste(text);
    if (pasted) this.show(pasted, 'Pasted');
  }

  private async written(write: (text: string) => Promise<void>): Promise<Copied | undefined> {
    const copied = this.canvas.busy() ? undefined : this.canvas.copy();
    if (!copied) return undefined;
    try {
      await write(copied.text);
      return copied;
    } catch (error) {
      console.error(error);
      this.canvas.announce('Nothing was copied: the clipboard could not be written');
      return undefined;
    }
  }

  /** For keys on the document; `shortcut` is that of duplicating. */
  onDuplicate(event: KeyboardEvent, shortcut: Shortcut): void {
    if (!shortcutOf(event, [shortcut])) return;
    // Never the browser's bookmark, also without anything to duplicate.
    event.preventDefault();
    const { document } = this.canvas;
    if (!mayRun(event, shortcut, document) || this.canvas.busy()) return;
    const pasted = this.canvas.duplicate();
    if (pasted) this.show(pasted, 'Duplicated');
  }

  onCopy(event: ClipboardEvent): void {
    const copied = this.copy(event);
    if (copied) this.canvas.announce(`Copied ${copied.what}`);
  }

  onCut(event: ClipboardEvent): void {
    if (this.canvas.locked()) return;
    const copied = this.copy(event);
    if (copied) this.cutCopied(copied);
  }

  private cutCopied(copied: Copied): void {
    const refused = this.canvas.cut(copied);
    this.canvas.announce(refused || `Cut ${copied.what}`);
  }

  onPaste(event: ClipboardEvent): void {
    if (!this.takes(event) || this.canvas.locked()) return;
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    const pasted = this.canvas.paste(text);
    if (pasted) this.show(pasted, 'Pasted');
  }

  /** Puts the selection on the clipboard of the event. */
  private copy(event: ClipboardEvent): Copied | undefined {
    if (!this.takes(event) || !event.clipboardData) return undefined;
    // Text that is marked outside the diagram, e.g. a problem, is what the user means.
    const marked = this.canvas.document.getSelection();
    if (marked && !marked.isCollapsed && !this.canvas.element.contains(marked.anchorNode)) {
      return undefined;
    }
    const copied = this.canvas.copy();
    if (!copied) return undefined;
    event.clipboardData.setData('text/plain', copied.text);
    event.preventDefault();
    return copied;
  }

  /**
   * Not while the user types, answers a question or the canvas is busy. Only the focus says where
   * the user types: run by `execCommand`, as VS Code does for the keys, the event goes to the field
   * that last had the caret, also after the focus has left it.
   */
  private takes(event: ClipboardEvent): boolean {
    const { document } = this.canvas;
    return (
      !event.defaultPrevented &&
      !isTextEntry(document.activeElement) &&
      !document.querySelector(OPEN_MODAL) &&
      !this.canvas.busy()
    );
  }

  private show(pasted: Pasted, done: string): void {
    this.canvas.show(pasted);
    this.canvas.announce(`${done} ${pasted.what}`);
  }
}

/**
 * Pastes a diagram given as text with `paste`. Other text changes nothing, and only text that looks
 * like a diagram of Cartouche says why.
 */
export function pasteDiagramText<M>(
  store: DocumentStore<M>,
  text: string,
  parse: (text: string) => M,
  paste: (copy: M) => Pasted | undefined,
): Pasted | undefined {
  let copy: M;
  try {
    copy = parse(text);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    if (OF_CARTOUCHE.test(text)) store.setNotice(`${NOT_PASTED} ${error.message}`);
    return undefined;
  }
  const pasted = paste(copy);
  if (pasted && store.notice()?.startsWith(NOT_PASTED)) store.setNotice(null);
  return pasted;
}

/** For a kind without notes and frames. */
const NO_ANNOTATIONS: AnnotationSupport<unknown> = {
  list: () => [],
  replace: (model) => model,
  targets: () => [],
};

/** The notes and frames of a kind; one without them has none. */
export const annotationsOf = <M>({
  annotations,
}: Pick<DiagramKind<M>, 'annotations'>): AnnotationSupport<M> =>
  annotations ?? (NO_ANNOTATIONS as AnnotationSupport<M>);

/**
 * Removes what was copied, in one undo step: the elements with `remove` of the kind, and the notes
 * and frames that were copied with them.
 */
export function cutFrom<M>(
  store: DocumentStore<M>,
  { annotations: copied, selected }: Copied,
  remove: (model: M) => M,
): void {
  store.apply((model) =>
    cutAnnotations(annotationsOf(store.kind), model, remove(model), { copied, selected }),
  );
}

/** The number, singular and plural of a sort of elements. */
export type Counted = readonly [count: number, one: string, many: string];

/** How many notes and frames there are, for {@link countText}. */
export function countedAnnotations(annotations: readonly Annotation[]): readonly Counted[] {
  const notes = annotations.filter(({ type }) => type === 'note').length;
  return [
    [notes, 'note', 'notes'],
    [annotations.length - notes, 'frame', 'frames'],
  ];
}

/** E.g. `1 class and 2 packages`. */
export function countText(...sorts: readonly Counted[]): string {
  const parts = sorts
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
  const last = parts.pop() ?? '';
  return parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
}

/** The smallest area around all of these; `undefined` for none. */
export function unionOf(rects: readonly Rect[]): Rect | undefined {
  if (rects.length === 0) return undefined;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

/** Every diagram has a name, which that of a copy is too. */
export interface NamedDiagram {
  readonly name: string;
}

/** How a kind takes elements out of its diagrams and puts them into one. */
export interface KindClipboard<M> {
  readonly kind: DiagramKind<M>;
  /** The elements among `ids` as a diagram of their own; `undefined` for none. */
  readonly copy: (model: M, ids: readonly string[]) => M | undefined;
  /** `added` is the part of `copy` that was taken, where that is not all of it. */
  readonly add: (model: M, copy: M, middle?: Point) => PastedPart<M> & { readonly added?: M };
  /** The ids of the elements that stand for themselves, not lines between them. */
  readonly idsOf: (model: M) => readonly string[];
  /** E.g. 2 classes and no package. */
  readonly counted: (copy: M) => readonly Counted[];
}

/** What the events of the clipboard and Mod+D take from a diagram and put into it. */
export function clipboardOf<M extends NamedDiagram>({
  kind,
  copy,
  add,
  idsOf,
  counted,
}: KindClipboard<M>) {
  const support = annotationsOf(kind);
  const rects = (model: M) => kind.layout(model).elements;

  /** The selection with its notes and frames as a diagram; `undefined` for nothing to copy. */
  const copyOf = (model: M, selected: readonly string[]): M | undefined => {
    const elements = copy(model, framedIds(support, model, selected));
    // The layout is only needed for the place of a note without its element.
    const free = support.list(model).some(({ id }) => selected.includes(id));
    const annotations = copiedAnnotations(support, model, {
      selected,
      taken: elements ? support.targets(elements) : [],
      places: free ? rects(model) : new Map(),
    });
    return annotations.length > 0
      ? support.replace(elements ?? kind.create(model.name), annotations)
      : elements;
  };

  /** One undo step; `undefined` when nothing was added. */
  const paste = (store: DocumentStore<M>, copied: M, middle?: Point): Pasted | undefined => {
    let ids: readonly string[] = [];
    let what = '';
    store.apply((model) => {
      const result = add(model, copied, middle);
      const annotated = pasteAnnotations(result, copied, middle);
      ids = [...result.ids, ...annotated.added.map(({ id }) => id)];
      what = countText(...counted(result.added ?? copied), ...countedAnnotations(annotated.added));
      return annotated.model;
    });
    if (ids.length === 0) return undefined;
    const elements = rects(store.model());
    const area = unionOf(ids.flatMap((id) => elements.get(id) ?? []));
    return area && { ids, area, what };
  };

  const pasteAnnotations = ({ diagram, idOf }: PastedPart<M>, copied: M, middle?: Point) => {
    const annotations = support.list(copied);
    if (annotations.length === 0) return { model: diagram, added: [] };
    const to = rects(diagram);
    const present = support.list(diagram).flatMap(({ type, id }) => (type === 'note' ? [id] : []));
    return pastedAnnotations(support, diagram, annotations, {
      idOf,
      from: rects(copied),
      to,
      obstacles: [...idsOf(diagram), ...present].flatMap((id) => to.get(id) ?? []),
      middle,
    });
  };

  return {
    /** The selection as text; `undefined` when there is nothing to copy. */
    copyText: (model: M, selected: readonly string[]): Copied | undefined => {
      const copied = copyOf(model, selected);
      if (!copied) return undefined;
      const annotations = support.list(copied);
      return {
        text: kind.serialize(copied),
        ids: idsOf(copied),
        annotations: annotations.map(({ id }) => id),
        selected,
        what: countText(...counted(copied), ...countedAnnotations(annotations)),
      };
    },
    duplicate: (store: DocumentStore<M>, ids: readonly string[]): Pasted | undefined => {
      const copied = copyOf(store.model(), ids);
      return copied && paste(store, copied);
    },
    pasteText: (store: DocumentStore<M>, text: string, middle: Point): Pasted | undefined => {
      const parse = (source: string) => kind.parse(source).model;
      return pasteDiagramText(store, text, parse, (copied) => paste(store, copied, middle));
    },
  };
}
