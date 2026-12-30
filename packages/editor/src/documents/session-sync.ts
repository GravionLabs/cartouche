// The model for the sync: apps/vscode/src/editor-session.ts of GravionLabs/ariadne at 58d8016.

import { inject, Injectable, signal } from '@angular/core';
import { DiagramFormatError } from '@gravionlabs/cartouche-format/errors';
import { schemaLineOf, withSchemaLine } from '@gravionlabs/cartouche-format/schema-line';
import { ViewMode } from '../canvas/view-mode';
import { type DocumentSession, HostError, type SessionDocument } from '../host/host';
import { HOST } from '../host/host-token';
import { DocumentRegistry, type OpenDocument } from './document-registry';
import { EDITOR_KINDS } from './editor-kind';
import { loadReader } from './load-reader';
import { Selection, SourceDraft } from './view-state';

/** The pause after the last change before it is sent to the host, in milliseconds. */
export const SESSION_PAUSE = 300;

const OUTSIDE = 'The document was changed outside the editor. Your last change was not applied.';

/** What is wrong with the text of the host, at the place it is (1-based). */
export interface UnreadableText {
  readonly message: string;
  readonly line: number;
  readonly column: number;
}

/** What is typed in the source panel and not yet part of the model. */
export interface TypedText {
  /** Reads it now. */
  flush(): void;
  /** The text if the model does not say it, as it is not valid or not read yet. */
  unapplied(): string | undefined;
}

type Reader = Awaited<ReturnType<typeof loadReader>>;

/**
 * Keeps one document and the {@link DocumentSession} of the host in step. The host owns the text:
 *
 * - A newer text of the host replaces the model. A change of the editor that the host has not got by
 *   then is dropped and the user is told; it was made on an older text.
 * - A change of the editor is sent after a pause, one edit at a time, with the version it was made
 *   on. A refused one is never sent again: the text of the host is taken over.
 * - A text that is older than, or as old as, the one known changes nothing.
 * - A read-only document is locked and shown in view mode, so no edit is made.
 */
@Injectable()
export class SessionSync {
  private readonly session: DocumentSession | undefined = inject(HOST).session;
  private readonly registry = inject(DocumentRegistry);
  private readonly kinds = inject(EDITOR_KINDS);
  private readonly viewMode = inject(ViewMode);
  /** The documents that are locked because they cannot be written. */
  private readonly locked = new WeakSet<OpenDocument>();

  private readonly open = signal<OpenDocument | null>(null);
  /** The document of the editor; `null` until the host has given a readable text. */
  readonly document = this.open.asReadonly();
  private readonly broken = signal<UnreadableText | null>(null);
  /** Set while the text of the host cannot be read. */
  readonly unreadable = this.broken.asReadonly();
  private readonly told = signal<readonly string[]>([]);
  readonly messages = this.told.asReadonly();
  private readonly failure = signal<string | null>(null);
  /** Why the document could not be loaded; {@link start} tries again. */
  readonly failed = this.failure.asReadonly();

  /** Set by who shows the source panel. */
  typed: () => TypedText | undefined = () => undefined;

  /** The field with typed text it has not committed. */
  private field: HTMLInputElement | HTMLTextAreaElement | undefined;
  /** The last draft the host was told, to tell it only of another one. */
  private drafted: string | null = null;

  private reader: Reader | undefined;
  /** The newest document of the host that is known. */
  private host: SessionDocument | undefined;
  /** The model and the schema line the host has, or is being sent. */
  private base: unknown;
  private baseLine: string | null = null;
  /** Counts the texts of the host that were taken over. */
  private epoch = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The edit that is on its way. */
  private sending: { readonly text: string; readonly version: number } | undefined;
  private stop: (() => void) | undefined;
  private closed = false;

  async start(): Promise<void> {
    const session = this.session;
    if (!session) throw new Error('The host has no document session.');
    this.failure.set(null);
    // Before the first read, so that no change is missed.
    this.stop ??= session.onChange((document) => this.receive(document));
    try {
      this.reader ??= await loadReader(this.kinds);
      const first = await session.read();
      if (this.closed) return;
      this.receive(first);
      // A change that arrived while the reader was loaded has not been shown yet.
      if (!this.open() && !this.broken()) this.show();
    } catch (error) {
      console.error(error);
      this.failure.set(`The document could not be loaded: ${reason(error)}`);
    }
  }

  /** Sends what is waiting and stops listening. */
  close(): void {
    this.typed()?.flush();
    this.flush();
    this.closed = true;
    this.stop?.();
  }

  dismiss(): void {
    this.told.set([]);
  }

  /** Something was typed, in `field` if it is one that commits later. */
  type(field?: HTMLInputElement | HTMLTextAreaElement): void {
    if (field) this.field = field;
    this.report();
  }

  /** The field committed what was typed. */
  committed(field: EventTarget | null): void {
    if (field === this.field) this.field = undefined;
  }

  /**
   * Has the field with typed text commit it, as leaving the field would. No other field is asked to:
   * committing normalizes what a field shows, which would change a document nobody typed in.
   */
  commitTyped(): void {
    const { field } = this;
    // A field with `data-preview` commits as it loses the focus.
    if (field?.isConnected && !field.dataset['preview']) {
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  /**
   * Tells the host what the document would be with everything typed, so that nothing is lost when the
   * editor is closed without notice.
   */
  report(): void {
    const { host } = this;
    if (!this.session?.draft || !host || this.closed) return;
    const text = this.outstanding();
    if (text === this.drafted) return;
    this.drafted = text;
    this.session.draft(text, host.version);
  }

  /** The model of the document may be another one now. */
  changed(): void {
    this.modelChanged();
    this.report();
  }

  private modelChanged(): void {
    const document = this.open();
    if (!document || this.broken() || this.atBase(document)) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.send(), SESSION_PAUSE);
  }

  /** Sends a waiting change now instead of after the pause, e.g. before the host saves. */
  flush(): void {
    void this.send();
  }

  private receive(document: SessionDocument): void {
    if (this.closed || (this.host && document.version <= this.host.version)) return;
    const sent = this.sending;
    this.host = document;
    // The host reports the edit that is on its way: the model has it already.
    if (sent && document.version === sent.version + 1 && lines(document.text) === sent.text) return;
    this.show();
  }

  /** Takes over the newest text of the host. */
  private show(): void {
    const { host, reader } = this;
    if (!host || !reader) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    const before = this.open();
    // What is selected was selected in this model; typed text read below may move the ids.
    const selected = before && {
      model: before.store.model(),
      ids: before.injector.get(Selection).ids(),
    };
    const typed = this.typed();
    typed?.flush();
    // What is typed in a field was typed over the older text.
    this.field = undefined;
    const unapplied = !!before && this.unapplied(before) !== undefined;
    const changed = !!before && !this.broken() && !this.atBase(before);
    this.epoch++;

    let read: ReturnType<Reader>;
    try {
      read = reader(host.text);
    } catch (error) {
      this.rebase(before);
      this.broken.set(locate(reader, host.text, error));
      if (changed || unapplied) this.tell(OUTSIDE);
      return;
    }
    const { editor, module, model, notes, schemaLine } = read;
    // The same change on both sides is not lost.
    const lost =
      unapplied ||
      (changed &&
        (before.module !== module ||
          write(before, before.store.model()) !==
            withSchemaLine(schemaLine, module.kind.serialize(model))));

    let document = before;
    if (document && document.module.kind === module.kind) {
      document.store.takeOver(model);
      document.store.takeOverSchemaLine(schemaLine);
    } else {
      if (document) this.registry.close(document.id);
      const { file } = host;
      document = this.registry.openLoaded(module, { model, name: editor.label, schemaLine, file });
    }
    const { injector, store } = document;
    if (host.readOnly && !this.locked.has(document)) {
      this.locked.add(document);
      this.viewMode.setReadOnly();
      store.lock();
    }
    this.rebase(document);
    // The source panel shows the text of the host, with what the model does not say.
    injector.get(SourceDraft).kept = {
      text: lines(host.text),
      model: this.base,
      schemaLine: this.baseLine,
    };
    const selection = injector.get(Selection);
    // In a new document nothing is selected yet.
    if (selected && document === before) {
      const elements = store.kind.layout(store.model()).elements;
      const ids = store.kind.carry?.(selected.model, store.model(), selected.ids) ?? selected.ids;
      const kept = ids.filter((id) => elements.has(id));
      const now = selection.ids();
      if (kept.length !== now.length || kept.some((id, i) => id !== now[i])) selection.set(kept);
    }
    this.broken.set(null);
    this.failure.set(null);
    this.open.set(document);
    if (lost) this.tell(OUTSIDE);
    if (notes.length > 0) this.tell(notes.join(' '));
  }

  private async send(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const document = this.open();
    const host = this.host;
    if (!document || !host || this.sending || this.broken() || this.closed) return;
    const { store } = document;
    const model = store.model();
    if (this.atBase(document)) return;
    let text: string;
    try {
      text = store.fileText(model);
    } catch (error) {
      console.error(error);
      this.tell(`Your last change cannot be written: ${reason(error)}`);
      return;
    }
    // E.g. moved there and back.
    const same = text === write(document, this.base, this.baseLine);
    this.rebase(document);
    if (same) return;

    const epoch = this.epoch;
    this.sending = { text, version: host.version };
    // The edit replaces the draft at the host.
    this.drafted = null;
    try {
      const answer = this.session!.edit(text, host.version);
      // What is typed and not part of the edit.
      this.report();
      this.accept(await answer, text, epoch);
    } catch (error) {
      await this.refused(error, epoch);
    }
    this.sending = undefined;
    this.modelChanged();
    this.report();
  }

  /** The text that no edit has told the host yet, if there is one. */
  private outstanding(): string | null {
    const document = this.open();
    if (!document || this.broken()) return null;
    const { store } = document;
    const field = this.field?.isConnected ? this.field : undefined;
    const source = this.unapplied(document);
    if (!field && source === undefined && this.atBase(document)) return null;
    const current = write(document, store.model());
    let text = current;
    if (field) {
      text = write(
        document,
        store.preview(() => commitField(field)),
      );
    }
    // Committing a field that changes the model replaces the text of the source panel.
    if (text === current && source !== undefined) {
      let invalid = false;
      const model = store.preview(() => void (invalid = store.tryReplaceText(source) !== null));
      // No model says it, so the text itself is what must not be lost.
      if (invalid) return source;
      text = write(document, model, schemaLineOf(source));
    }
    return text === undefined || text === write(document, this.base, this.baseLine) ? null : text;
  }

  /** The text of the source panel that the model does not say, also of one closed since. */
  private unapplied({ store, injector }: OpenDocument): string | undefined {
    const typed = this.typed();
    if (typed) return typed.unapplied();
    const { kept } = injector.get(SourceDraft);
    return kept?.invalid && kept.model === store.model() ? kept.text : undefined;
  }

  /** Whether the document holds what the host has, or is being sent. */
  private atBase({ store }: OpenDocument): boolean {
    return store.model() === this.base && store.schemaLine() === this.baseLine;
  }

  private rebase(document: OpenDocument | null): void {
    this.base = document?.store.model();
    this.baseLine = document?.store.schemaLine() ?? null;
  }

  private accept(result: SessionDocument, sent: string, epoch: number): void {
    // A newer text may have arrived before the answer.
    if (this.closed || result.version <= this.host!.version) return;
    this.host = result;
    // A host may change the text on its way, e.g. its line breaks.
    if (epoch !== this.epoch || (lines(result.text) !== sent && this.says(result.text) !== sent)) {
      this.show();
    }
  }

  private async refused(error: unknown, epoch: number): Promise<void> {
    console.error(error);
    let current: SessionDocument | undefined;
    try {
      current = await this.session!.read();
    } catch (failed) {
      console.error(failed);
    }
    if (this.closed) return;
    const newer = !!current && current.version > this.host!.version;
    if (newer) this.host = current;
    // Without a newer text and none taken over since, the model still has the refused change.
    // What was changed after a text taken over since is not part of it, and stays.
    if (newer || epoch === this.epoch) {
      this.rebase(this.open());
      this.show();
    }
    this.tell(
      error instanceof HostError && error.code === 'changed-on-disk'
        ? OUTSIDE
        : `Your last change was not applied: ${reason(error)}`,
    );
  }

  private says(text: string): string | undefined {
    try {
      const { module, model, schemaLine } = this.reader!(text);
      return withSchemaLine(schemaLine, module.kind.serialize(model));
    } catch {
      return undefined;
    }
  }

  private tell(message: string): void {
    this.told.update((told) => (told.includes(message) ? told : [...told, message]));
  }
}

/** Does what leaving the field would do to the model, and leaves the field as it is typed. */
function commitField(field: HTMLInputElement | HTMLTextAreaElement): void {
  const { value, selectionStart, selectionEnd } = field;
  // `data-preview` names the event of a field that does more than change the model.
  field.dispatchEvent(new Event(field.dataset['preview'] ?? 'change'));
  field.value = value;
  field.setSelectionRange(selectionStart, selectionEnd);
}

/** The text of a file with this model; `undefined` when it cannot be written. */
function write(
  { store }: OpenDocument,
  model: unknown,
  schemaLine: string | null = store.schemaLine(),
): string | undefined {
  try {
    return store.fileText(model, schemaLine);
  } catch {
    return undefined;
  }
}

/** With `\n` alone, as the source panel and `serialize` have it. */
function lines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function locate(reader: Reader, text: string, error: unknown): UnreadableText {
  const at =
    error instanceof DiagramFormatError
      ? (error.range ?? reader.locate(text, error.path))
      : undefined;
  return { message: reason(error), line: at?.line ?? 1, column: at?.column ?? 1 };
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
