// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/source-sync.ts.

import { linkedSignal, signal } from '@angular/core';
import {
  type DiagramFormatError,
  hasYamlComments,
  locatePath,
  pathAt,
  type SourceRange,
} from '@gravionlabs/cartouche-format';
import type { DocumentStore } from '../documents/document-store';
import type { SourceDraft } from '../documents/view-state';

/** The pause after the last keystroke before the text is read. */
export const SOURCE_DEBOUNCE_MS = 300;

/** What is wrong with the text, at the place it is. */
export interface SourceError {
  readonly message: string;
  /** 1-based, like the column. */
  readonly line: number;
  readonly column: number;
}

export type SourceStatus =
  /** The diagram is what the text says. */
  | { readonly kind: 'synced' }
  /** The text changed and has not been read yet. */
  | { readonly kind: 'pending' }
  /** The text is not a document; the diagram stays as it was. */
  | { readonly kind: 'error'; readonly error: SourceError };

/**
 * Keeps the text of the source panel and a {@link DocumentStore} in step.
 *
 * - Diagram to text: after a change of the model that did not come from the text, the text becomes
 *   that of the new model. The owner reports changes with {@link modelChanged}.
 * - Text to diagram: the text is read after a short pause. A valid one is applied as one undo step,
 *   an invalid one is reported and changes nothing.
 *
 * A model that came from the text never rewrites it, so the user's typing is left alone.
 */
export class SourceSync<T = unknown> {
  /** The model and the schema line the text stands for. */
  private seen: T;
  private seenLine: string | null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly current;
  private readonly state = signal<SourceStatus>({ kind: 'synced' });

  readonly text;
  readonly status = this.state.asReadonly();
  /**
   * Comments are not kept (ADR 0002, rule 11). Of a pending text it is still what the text before
   * had: a text is looked at once it is read, so that it is not parsed twice.
   */
  readonly commented;

  constructor(
    private readonly store: DocumentStore<T>,
    private readonly draft?: SourceDraft,
  ) {
    this.seen = store.model();
    this.seenLine = store.schemaLine();
    const kept = this.keptText();
    this.current = signal(kept ?? store.fileText(this.seen, this.seenLine));
    this.text = this.current.asReadonly();
    const commented = linkedSignal<{ text: string; pending: boolean }, boolean>({
      source: () => ({ text: this.current(), pending: this.state().kind === 'pending' }),
      computation: ({ text, pending }, previous) =>
        pending ? (previous?.value ?? false) : hasYamlComments(text),
    });
    this.commented = commented.asReadonly();
    if (kept !== null) this.apply();
  }

  /** The user changed the text. */
  edit(text: string): void {
    if (text === this.current()) return;
    this.current.set(text);
    this.state.set({ kind: 'pending' });
    this.cancel();
    this.timer = setTimeout(() => this.apply(), SOURCE_DEBOUNCE_MS);
  }

  /** The text the model does not say, as it is not valid or not read yet; if there is one. */
  unapplied(): string | undefined {
    // Once the model is another one, the text is about to be replaced by it.
    return this.state().kind === 'synced' || this.outdated() ? undefined : this.current();
  }

  /** Reads a pending text now instead of after the pause. */
  flush(): void {
    if (this.timer !== undefined) this.apply();
  }

  /** The model or the schema line of the store may be another one now. */
  modelChanged(): void {
    if (!this.outdated()) return;
    this.cancel();
    this.seen = this.store.model();
    this.seenLine = this.store.schemaLine();
    this.current.set(this.keptText() ?? this.store.fileText(this.seen, this.seenLine));
    this.state.set({ kind: 'synced' });
  }

  /** Applies what is pending and keeps a text that says more than the model. */
  close(): void {
    this.flush();
    this.modelChanged();
    if (!this.draft) return;
    const text = this.current();
    this.draft.kept =
      text === this.store.fileText(this.seen, this.seenLine)
        ? null
        : {
            text,
            model: this.seen,
            schemaLine: this.seenLine,
            invalid: this.state().kind === 'error',
          };
  }

  /** Where the elements are in the text; none while the text and the diagram differ. */
  rangesOf(ids: readonly string[]): readonly SourceRange[] {
    if (this.state().kind !== 'synced') return [];
    return ids.flatMap((id) => {
      const path = this.store.kind.pathOf(this.seen, id);
      const range = path && locatePath(this.current(), path);
      return range ? [range] : [];
    });
  }

  /** The element at a place of the text; none while the text and the diagram differ. */
  elementAt(line: number, column: number): string | undefined {
    if (this.state().kind !== 'synced') return undefined;
    const path = pathAt(this.current(), line, column);
    return path ? this.store.kind.elementAt(this.seen, path) : undefined;
  }

  private outdated(): boolean {
    return this.store.model() !== this.seen || this.store.schemaLine() !== this.seenLine;
  }

  /** The kept text, if it is about what the text stands for now. */
  private keptText(): string | null {
    const kept = this.draft?.kept;
    return kept?.model === this.seen && kept.schemaLine === this.seenLine ? kept.text : null;
  }

  private cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private apply(): void {
    this.cancel();
    // The diagram changed under a pending text, which is then about an older one.
    if (this.outdated()) {
      this.modelChanged();
      return;
    }
    const error = this.store.tryReplaceText(this.current());
    if (error) {
      this.state.set({ kind: 'error', error: this.locate(error) });
      return;
    }
    this.store.setError(null);
    this.seen = this.store.model();
    this.seenLine = this.store.schemaLine();
    this.state.set({ kind: 'synced' });
  }

  private locate({ message, path, range }: DiagramFormatError): SourceError {
    const at = range ?? locatePath(this.current(), path);
    return { message, line: at?.line ?? 1, column: at?.column ?? 1 };
  }
}
