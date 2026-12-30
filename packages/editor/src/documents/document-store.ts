import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import type { DiagramKind } from '@gravionlabs/cartouche-format';
// Single files: the package as a whole brings YAML and the layout into the first bundle.
import { withoutDangling } from '@gravionlabs/cartouche-format/annotation-edits';
import { DiagramFormatError } from '@gravionlabs/cartouche-format/errors';
import { schemaLineOf, withSchemaLine } from '@gravionlabs/cartouche-format/schema-line';
import { patchState, signalState } from '@ngrx/signals';
import type { FileRef } from '../host/host';

/** The most undo steps a document keeps; the oldest are dropped first. */
export const HISTORY_LIMIT = 100;

/** What a document starts with. */
export interface DocumentInit<T = unknown> {
  readonly id: string;
  readonly kind: DiagramKind<T>;
  readonly model: T;
  /** Shown on the tab. */
  readonly name: string;
  /** Set when the model is nowhere saved as it is, e.g. after a conversion. */
  readonly unsaved?: boolean;
  /** The file it was read from. */
  readonly file?: FileRef;
  /** Set when the document was restored from this draft, which it then takes over. */
  readonly draftId?: string;
  /** The text of the file the model is based on. */
  readonly base?: string;
  /** The schema line of the text the model was read from (ADR 0569). */
  readonly schemaLine?: string | null;
  /** Set when the file no longer holds `base`: writing it in place loses what others wrote. */
  readonly diverged?: boolean;
}

export const DOCUMENT_INIT = new InjectionToken<DocumentInit>('DocumentInit');

/** The saved state of a document that was never saved as it is; equal to no model. */
const NOT_SAVED = Symbol('not saved');

interface State {
  readonly name: string;
  readonly model: unknown;
  /** The model as last saved. Models are immutable, so identity means unchanged. */
  readonly saved: unknown;
  /** The schema line of the file, which is kept beside the model (ADR 0569). */
  readonly schemaLine: string | null;
  readonly savedSchemaLine: string | null;
  /** Its file was deleted, and it was not written or read since. */
  readonly missing: boolean;
  readonly past: readonly unknown[];
  readonly future: readonly unknown[];
  readonly error: string | null;
  readonly notice: string | null;
  readonly file: FileRef | null;
  readonly base: string | null;
  readonly diverged: boolean;
}

/** What an edit changes. */
type Content = Pick<State, 'model' | 'schemaLine' | 'past' | 'future' | 'error'>;

function newDraftId(): string {
  // `crypto.randomUUID` is missing on pages served without TLS.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * One open document of any kind: model, undo history, saved state and error. It works only through
 * {@link DiagramKind}. Each document has its own instance, in its own injector.
 */
@Injectable()
export class DocumentStore<T = unknown> {
  private readonly init = inject(DOCUMENT_INIT) as DocumentInit<T>;

  readonly id = this.init.id;
  readonly kind = this.init.kind;
  /** Names the draft of this document; unlike `id` it differs from those of earlier sessions. */
  readonly draftId = this.init.draftId ?? newDraftId();

  private readonly state = signalState<State>({
    name: this.init.name,
    model: this.init.model,
    saved: this.init.unsaved ? NOT_SAVED : this.init.model,
    schemaLine: this.init.schemaLine ?? null,
    savedSchemaLine: this.init.schemaLine ?? null,
    missing: false,
    past: [],
    future: [],
    error: null,
    notice: null,
    file: this.init.file ?? null,
    base: this.init.base ?? null,
    diverged: this.init.diverged ?? false,
  });

  /** The text of the last file that could be written, for {@link recoveryText}. */
  private written: string | null = null;

  constructor() {
    this.keepText();
  }

  /**
   * What {@link preview} tries, beside the state: no signal changes, so nothing that is reset by a
   * change of the model, such as an open field, is lost.
   */
  private trial: Content | null = null;

  /** Set while {@link preview} runs, for who must not show anything of what is only tried. */
  get previewing(): boolean {
    return this.trial !== null;
  }

  /** Where the document was read from or last saved to; `null` when it has no file yet. */
  readonly file = computed(() => this.state.file());
  readonly name = computed(() => this.state.name());
  /** The text of the file as it was last read or written here; `null` when that is not known. */
  readonly base = computed(() => this.state.base());
  /**
   * The file has changed since {@link base}, which its ref does not show: it was read anew for a
   * restored draft. Saving in place has to ask first.
   */
  readonly diverged = computed(() => this.state.diverged());
  readonly model = computed(() => this.state.model() as T);
  /** The first line of the file when it names its schema; a change of it has no undo step. */
  readonly schemaLine = computed(() => this.state.schemaLine());
  readonly error = computed(() => this.state.error());
  /** Something to tell about the document that is no error. */
  readonly notice = computed(() => this.state.notice());
  private readonly locks = signal(0);
  /**
   * While set, the document is only looked at: no edit and no undo changes its model. Only
   * {@link takeOver} does.
   */
  readonly locked = computed(() => this.locks() > 0);
  /**
   * Whether the model or the schema line differs from what was last saved or read: the changes made
   * here.
   */
  readonly edited = computed(
    () =>
      this.state.model() !== this.state.saved() ||
      this.state.schemaLine() !== this.state.savedSchemaLine(),
  );
  /** Whether closing would lose something: changes made here, or the file is gone. */
  readonly dirty = computed(() => this.edited() || this.state.missing());
  /** Unsaved from the start and as it was then, such as an untouched sample: nothing was done. */
  readonly pristine = computed(
    () =>
      this.state.saved() === NOT_SAVED &&
      !this.state.missing() &&
      this.state.model() === this.init.model &&
      this.state.schemaLine() === (this.init.schemaLine ?? null),
  );
  readonly canUndo = computed(() => !this.locked() && this.state.past().length > 0);
  readonly canRedo = computed(() => !this.locked() && this.state.future().length > 0);

  /** Locks the model until the returned function is called; calling it again does nothing. */
  lock(): () => void {
    this.locks.update((n) => n + 1);
    let held = true;
    return () => {
      if (held) this.locks.update((n) => n - 1);
      held = false;
    };
  }

  /**
   * The text of the file: the schema line, then what the kind writes for the model. Whoever writes or
   * compares the text of a file asks here.
   */
  fileText(model: T = this.model(), schemaLine: string | null = this.schemaLine()): string {
    return withSchemaLine(schemaLine, this.kind.serialize(model));
  }

  /**
   * Applies one edit as one undo step. An edit that returns the model it got records nothing. The
   * notes and frames of an element that the edit removes let go of it in the same step.
   */
  apply(change: (model: T) => T): void {
    if (!this.locked()) this.record(this.edit(change));
  }

  /**
   * The model `change` would give; the document and its history stay as they are. Only the edits
   * see what is tried, {@link model} does not.
   */
  preview(change: () => void): T {
    const outer = this.trial;
    this.trial = this.content();
    try {
      change();
      return this.current();
    } finally {
      this.trial = outer;
    }
  }

  /**
   * Takes over a model that was changed outside the editor, e.g. in the file or by the host that
   * owns the document, as one undo step; also while the document is locked.
   */
  takeOver(next: T): void {
    this.record(next);
  }

  /** Takes over the schema line of a text from outside the editor, as {@link takeOver}. */
  takeOverSchemaLine(schemaLine: string | null): void {
    this.change({ schemaLine });
  }

  private record(next: T): void {
    const before = this.current();
    if (next === before) return;
    this.change({
      model: next,
      past: [...this.content().past, before].slice(-HISTORY_LIMIT),
      future: [],
      error: null,
    });
  }

  /**
   * Changes the model within the last undo step, for an edit that completes the one before, such as
   * the name of an element just added. An edit that returns the model it got changes nothing.
   */
  amend(change: (model: T) => T): void {
    if (this.locked()) return;
    const before = this.current();
    const next = this.edit(change);
    if (next === before) return;
    this.change({ model: next, future: [], error: null });
  }

  /**
   * Takes back the last edit as if it had not been made: nothing brings it back. For an element that
   * was added and then given up.
   */
  discard(): void {
    if (this.locked()) return;
    const { past } = this.content();
    if (past.length === 0) return;
    this.change({ model: past[past.length - 1], past: past.slice(0, -1), future: [], error: null });
  }

  undo(): void {
    if (this.locked()) return;
    const { past, future, model } = this.content();
    if (past.length === 0) return;
    this.change({
      model: past[past.length - 1],
      past: past.slice(0, -1),
      future: [model, ...future],
      error: null,
    });
  }

  redo(): void {
    if (this.locked()) return;
    const { past, future, model } = this.content();
    if (future.length === 0) return;
    this.change({
      model: future[0],
      past: [...past, model],
      future: future.slice(1),
      error: null,
    });
  }

  /**
   * Replaces the model by that of a text, as one undo step; a text that says the same is no step.
   * The schema line becomes that of the text, without a step of its own. Returns `false`, keeping the model and setting the error, when the text is not a document.
   */
  replaceText(text: string): boolean {
    const error = this.tryReplaceText(text);
    this.setError(error?.message ?? null);
    return !error;
  }

  /**
   * As {@link replaceText}, but returns why the text is not a document and leaves the error of the
   * document alone, for who shows it at its place in the text.
   */
  tryReplaceText(text: string): DiagramFormatError | null {
    let next: T;
    try {
      next = this.kind.parse(text).model;
    } catch (error) {
      if (!(error instanceof DiagramFormatError)) throw error;
      return error;
    }
    if (this.locked()) return null;
    if (this.kind.serialize(next) !== this.kind.serialize(this.current())) this.record(next);
    this.change({ schemaLine: schemaLineOf(text) });
    return null;
  }

  /**
   * Only after the write has finished. `model` is what was written, which may be older than the
   * model by now. `base` is the text the file then holds, with the schema line that was written.
   */
  markSaved(
    model: T,
    name: string = this.name(),
    file: FileRef | null = this.file(),
    base: string | null = null,
  ): void {
    patchState(this.state, {
      saved: model,
      savedSchemaLine: base === null ? this.state.schemaLine() : schemaLineOf(base),
      missing: false,
      name,
      file,
      base,
      diverged: false,
      error: null,
    });
  }

  /**
   * The file has another name now: the document follows it, with its model, what is unsaved and its
   * history as they are.
   */
  rename(file: FileRef): void {
    patchState(this.state, { name: file.name, file });
  }

  /**
   * The file of the document was deleted: it counts as unsaved, but that is no change made here.
   */
  markMissing(): void {
    patchState(this.state, { missing: true });
  }

  setError(error: string | null): void {
    this.change({ error });
  }

  setNotice(notice: string | null): void {
    patchState(this.state, { notice });
  }

  /**
   * The text to rescue the work with: that of the file, or, when the model cannot be written, that
   * of the last one that could. `null` when none ever could.
   */
  recoveryText(): string | null {
    this.keepText();
    return this.written;
  }

  private keepText(): void {
    try {
      this.written = this.fileText(this.state.model() as T, this.state.schemaLine());
    } catch {
      // The text of an earlier model stays.
    }
  }

  /** The model after an edit made here, not in the text: what a person wrote there is kept as it is. */
  private edit(change: (model: T) => T): T {
    const before = this.current();
    return withoutDangling(this.kind, before, change(before));
  }

  private current(): T {
    return (this.trial ? this.trial.model : this.state.model()) as T;
  }

  /** Every edit ends here: it changes what is tried while {@link preview} runs, else the state. */
  private change(changes: Partial<Content>): void {
    if (this.trial) {
      this.trial = { ...this.trial, ...changes };
      return;
    }
    patchState(this.state, changes);
    if ('model' in changes || 'schemaLine' in changes) this.keepText();
  }

  private content(): Content {
    if (this.trial) return this.trial;
    const { model, schemaLine, past, future, error } = this.state;
    return {
      model: model(),
      schemaLine: schemaLine(),
      past: past(),
      future: future(),
      error: error(),
    };
  }
}
