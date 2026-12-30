// The way of the clipboard, the same for every kind of diagram: the events of the page, Mod+D, what
// is told about them, and the reading of a pasted text. A kind says what it copies and pastes.
import type { Point, Rect } from '@gravionlabs/cartouche-format';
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
  /** E.g. `2 classes`. */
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

/** E.g. `1 class and 2 packages`, from the number, singular and plural of each sort. */
export function countText(
  ...sorts: readonly (readonly [count: number, one: string, many: string])[]
): string {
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

/** How a kind takes elements out of its diagrams and puts them into one. */
export interface KindClipboard<M> {
  /** The elements among `ids` as a diagram of their own; `undefined` for none. */
  readonly copy: (model: M, ids: readonly string[]) => M | undefined;
  /** `added` is the part of `copy` that was taken, where that is not all of it. */
  readonly add: (
    model: M,
    copy: M,
    middle?: Point,
  ) => { diagram: M; ids: readonly string[]; added?: M };
  /** The ids of the copied elements that stand for themselves, not lines between them. */
  readonly idsOf: (copy: M) => readonly string[];
  /** E.g. `2 classes`. */
  readonly whatOf: (copy: M) => string;
  readonly serialize: (model: M) => string;
  readonly parse: (text: string) => M;
  /** By id, where the elements of a diagram are drawn. */
  readonly layout: (model: M) => ReadonlyMap<string, Rect>;
}

/** What the events of the clipboard and Mod+D take from a diagram and put into it. */
export function clipboardOf<M>(kind: KindClipboard<M>) {
  /** One undo step; `undefined` when nothing was added. */
  const paste = (store: DocumentStore<M>, copy: M, middle?: Point): Pasted | undefined => {
    let ids: readonly string[] = [];
    let added = copy;
    store.apply((model) => {
      const result = kind.add(model, copy, middle);
      ids = result.ids;
      added = result.added ?? copy;
      return result.diagram;
    });
    const elements = kind.layout(store.model());
    const area = unionOf(ids.flatMap((id) => elements.get(id) ?? []));
    return area && { ids, area, what: kind.whatOf(added) };
  };
  return {
    /** The selection as text; `undefined` when there is nothing to copy. */
    copyText: (model: M, ids: readonly string[]): Copied | undefined => {
      const copy = kind.copy(model, ids);
      return copy && { text: kind.serialize(copy), ids: kind.idsOf(copy), what: kind.whatOf(copy) };
    },
    duplicate: (store: DocumentStore<M>, ids: readonly string[]): Pasted | undefined => {
      const copy = kind.copy(store.model(), ids);
      return copy && paste(store, copy);
    },
    pasteText: (store: DocumentStore<M>, text: string, middle: Point): Pasted | undefined => {
      return pasteDiagramText(store, text, kind.parse, (copy) => paste(store, copy, middle));
    },
  };
}
