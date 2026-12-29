// Editing the text of a line where it stands, for whatever kind has lines on its canvas: a double
// click on the text, or Enter or F2 while only that line is selected. The field and the step of undo
// are those of renaming, see `rename-in-place.ts`. A canvas may also open the field for a
// line that was just drawn.

import { computed, DOCUMENT, inject } from '@angular/core';
import type { Canvas } from '../canvas/canvas';
import type {
  CanvasConnection,
  CanvasLineText,
  CanvasLineTextClick,
  CanvasPoint,
} from '../canvas/canvas-model';
import { ViewMode } from '../canvas/view-mode';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import { mayRun, type Shortcut, shortcutById, shortcutOf } from '../shortcuts/shortcuts';
import { RenameInPlace } from './rename-in-place';

const RENAME = shortcutById('rename')!;

/** Room around a text for its field, to bring it into view. */
const AREA = { width: 120, height: 24 };

/** What has the key Enter for itself. */
const CONTROLS = 'button, a[href], summary, [role="button"], [role="menu"], [role="menuitem"]';

/** What a canvas gives the editing of a text of its lines. */
export interface LineTextCanvas<M> {
  readonly store: DocumentStore<M>;
  readonly selection: Selection;
  canvas(): Canvas;
  announce(message: string): void;
  /** The `key` of the text among those of a line. */
  readonly key: string;
  /** What the text is, as it is told. */
  readonly name: string;
  /** The key that starts the editing, as the kind lists it; F2 does it too. */
  readonly shortcut: Shortcut;
  /** The text of the line; empty when it has none yet, undefined when the id is no such line. */
  textOf(model: M, id: string): string | undefined;
  /** What the field of a line without a text starts with; else it is empty. */
  startOf?(model: M, id: string): string;
  /** The line as the canvas draws it. */
  lineOf(id: string): CanvasConnection | undefined;
  /** Why a text cannot be read; nothing when it can. Without it every text is taken. */
  refusal?(model: M, id: string, text: string): string | undefined;
  /** The model with the new text; the same model when nothing changes. */
  change(model: M, id: string, text: string): M;
}

export class LineTextInPlace<M> {
  private readonly document = inject(DOCUMENT);
  private readonly viewMode = inject(ViewMode);
  /** Whether the last text that was kept differs from the one before. */
  private changed = false;
  /** What the field talks to, see `cx-rename-field`. */
  readonly field: RenameInPlace<M>;

  constructor(private readonly of: LineTextCanvas<M>) {
    this.field = new RenameInPlace<M>({
      store: of.store,
      selection: of.selection,
      canvas: () => of.canvas(),
      announce: (message) => of.announce(message),
      has: (id) => this.textIn(id) !== undefined,
      nameOf: () => of.name,
      areaOf: (id) => areaOf(of.lineOf(id)!, of.key),
      refusal: (model, id, text) => of.refusal?.(model, id, text),
      rename: (model, id, text) => {
        const next = of.change(model, id, text);
        this.changed = next !== model;
        return next;
      },
      messages: {
        kept: () => `${of.name} kept`,
        named: (id) => {
          if (!this.changed) return `${of.name} kept`;
          return `${of.name} ${this.textIn(id) ? 'changed' : 'removed'}`;
        },
      },
    });
  }

  /** The text that has the field, for `editedText` of the canvas; none where nothing is edited. */
  readonly edited = computed<CanvasLineText | undefined>(() => {
    const id = this.field.renaming();
    if (id === undefined || this.of.store.locked() || this.viewMode.on()) return undefined;
    return this.textIn(id) === undefined ? undefined : { lineId: id, key: this.of.key };
  });

  /** What the field holds. */
  readonly value = computed(() => {
    const id = this.field.renaming();
    if (id === undefined) return '';
    return this.textIn(id) || (this.of.startOf?.(this.of.store.model(), id) ?? '');
  });

  /**
   * Shows the field of a line that was just drawn, so that its text is part of the step of undo that
   * added it; false where no field opens: in view mode and in a locked document.
   */
  typeAdded(id: string): boolean {
    if (this.viewMode.on() || this.of.store.locked() || this.textIn(id) === undefined) return false;
    this.of.canvas().revealWhenDrawn(areaOf(this.of.lineOf(id)!, this.of.key));
    this.field.nameAdded(id);
    return true;
  }

  /** For keys on the document. */
  onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [this.of.shortcut, RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    if (shortcut !== RENAME && !this.inDiagram(event.target as Element)) return;
    const [id, ...more] = this.of.selection.ids();
    if (id === undefined || more.length > 0 || this.textIn(id) === undefined) return;
    // While a line waits for its target, Enter is for that.
    if (this.viewMode.on() || this.of.store.locked() || this.of.canvas().connecting()) return;
    event.preventDefault();
    this.field.start(id);
  }

  onDoubleClick({ lineId, key, event }: CanvasLineTextClick): void {
    if (key !== this.of.key || this.viewMode.on()) return;
    this.field.at(event, lineId);
  }

  /** The text of a line the canvas draws; a line to what is not there is not drawn. */
  private textIn(id: string): string | undefined {
    const text = this.of.textOf(this.of.store.model(), id);
    return this.of.lineOf(id) ? text : undefined;
  }

  /** Whether a key pressed there is meant for the diagram. */
  private inDiagram(target: Element): boolean {
    if (target === this.document.body) return true;
    return target.closest('cx-canvas') !== null && target.closest(CONTROLS) === null;
  }
}

/** Where the text of a line is, or comes to be: in the middle of the line. */
function areaOf({ texts, path }: CanvasConnection, key: string) {
  const at = texts?.find((text) => text.key === key)?.position ?? middleOf(path ?? []);
  return { x: at.x - AREA.width / 2, y: at.y - AREA.height / 2, ...AREA };
}

/** The point halfway along a line. */
function middleOf(path: readonly CanvasPoint[]): CanvasPoint {
  const lengths = path.slice(1).map((to, i) => Math.hypot(to.x - path[i]!.x, to.y - path[i]!.y));
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (length > 0 && left <= length) {
      const [from, to, at] = [path[i]!, path[i + 1]!, left / length];
      return { x: from.x + (to.x - from.x) * at, y: from.y + (to.y - from.y) * at };
    }
    left -= length;
  }
  return path[0] ?? { x: 0, y: 0 };
}
