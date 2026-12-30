// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/editor-session.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  type FailureCode,
  type HostMessage,
  parseEditorMessage,
  PROTOCOL_VERSION,
  type Question,
} from '@gravionlabs/cartouche-editor-protocol';
import { LinkedPathError } from './linked-path';

export interface TextState {
  readonly text: string;
  readonly version: number;
  /** Set when the document cannot be written; it then takes no edit and no draft. */
  readonly readOnly?: true;
  /** The name of its file; left out when it was never saved. */
  readonly file?: string;
}

/** The text document behind one editor, as far as a session needs it. */
export interface SessionDocument {
  read(): TextState;
  /** Replaces the whole text, in one undo step; resolves to whether it was applied. */
  replace(text: string): PromiseLike<boolean>;
}

/** The webview and the window around it, as far as a session needs them. */
export interface SessionView {
  post(message: HostMessage): void;
  confirm(question: Question): PromiseLike<string | null>;
  copy(text: string): PromiseLike<void>;
  /**
   * Opens the diagram that a path of the document names; fails with a {@link LinkedPathError} when it
   * is missing or may not be opened.
   */
  openLinked(path: string): PromiseLike<void>;
}

type Reply = HostMessage extends infer M ? (M extends HostMessage ? Omit<M, 'v'> : never) : never;

/**
 * One open diagram: what goes between a text document and the editor in its webview. The document is
 * the source of truth. An edit of the editor is applied only to the version it was made on, so one
 * that is late or arrives twice changes nothing. Changes the document gets from anywhere else are
 * sent to the webview.
 */
export class EditorSession {
  private queue: Promise<unknown> = Promise.resolve();
  /** The edit that is being applied. */
  private applying: TextState | undefined;

  /** The text the document is to have if the webview goes now. */
  private draft: { readonly text: string; readonly version: number } | undefined;
  /** The versions before and after the last edit that was applied with no other change since. */
  private edited: { readonly from: number; readonly to: number } | undefined;
  private closed = false;

  constructor(
    private readonly document: SessionDocument,
    private readonly view: SessionView,
  ) {}

  /** A message from the webview; anything that is not part of the protocol is ignored. */
  receive(data: unknown): void {
    const message = parseEditorMessage(data);
    if (!message) return;
    if (message.type === 'draft') {
      const { text, version } = message;
      this.draft = text === null ? undefined : { text, version };
      return;
    }
    const { id } = message;
    switch (message.type) {
      // In the queue, so that a text read after an edit has it.
      case 'read':
        this.enqueue(id, async () => this.post({ type: 'document', id, ...this.document.read() }));
        break;
      case 'edit':
        this.draft = undefined;
        this.enqueue(id, () => this.edit(id, message.text, message.version));
        break;
      // Not in the queue: a question that waits for the user must not hold up the edits.
      case 'confirm':
        void this.answer(id, async () =>
          this.post({ type: 'answer', id, answer: await this.view.confirm(message.question) }),
        );
        break;
      case 'copy':
        void this.answer(id, async () => {
          await this.view.copy(message.text);
          this.post({ type: 'copied', id });
        });
        break;
      case 'open-linked':
        void this.answer(id, async () => {
          await this.view.openLinked(message.path);
          this.post({ type: 'opened', id });
        });
        break;
    }
  }

  /** The text of the document changed, by whom ever. */
  documentChanged(): void {
    const current = this.document.read();
    const { text, version } = current;
    const own = this.applying;
    // The answer to the edit that is being applied tells the editor.
    if (own && version === own.version + 1 && lines(text) === lines(own.text)) return;
    this.post({ type: 'changed', ...current });
  }

  /** Resolves when the edits received so far are answered. */
  async idle(): Promise<void> {
    await this.queue;
  }

  /**
   * The webview is gone. What it still had to say, and no edit said, is applied now, unless the
   * document has changed otherwise since. Resolves to whether that changed the document.
   */
  async close(): Promise<boolean> {
    this.closed = true;
    await this.idle();
    const { draft, edited } = this;
    this.draft = undefined;
    if (!draft) return false;
    const { text, version, readOnly } = this.document.read();
    if (readOnly) return false;
    const current =
      draft.version === version || (edited?.from === draft.version && edited.to === version);
    return current && lines(text) !== lines(draft.text) && this.document.replace(draft.text);
  }

  private async edit(id: string, text: string, version: number): Promise<void> {
    const before = this.document.read();
    // The editor offers none; one that arrives all the same is dropped without an error.
    if (before.readOnly) {
      this.post({ type: 'document', id, ...before });
      return;
    }
    if (before.version !== version) {
      this.fail(id, 'changed-on-disk', 'The document changed.');
      return;
    }
    if (lines(before.text) !== lines(text)) {
      this.applying = { text, version };
      let applied: boolean;
      try {
        applied = await this.document.replace(text);
      } finally {
        this.applying = undefined;
      }
      if (!applied) {
        const changed = this.document.read().version !== version;
        this.fail(
          id,
          changed ? 'changed-on-disk' : 'denied',
          changed ? 'The document changed.' : 'VS Code did not apply the change.',
        );
        return;
      }
      // Another change may have landed before this one was reported as applied. A draft made on the
      // version before must not replace that one.
      const after = this.document.read();
      if (after.version === version + 1 && lines(after.text) === lines(text)) {
        this.edited = { from: version, to: after.version };
      }
    }
    this.post({ type: 'document', id, ...this.document.read() });
  }

  private enqueue(id: string, work: () => Promise<void>): void {
    this.queue = this.queue.then(() => this.answer(id, work));
  }

  /** Runs what answers a request, and answers with the failure if it does not work. */
  private async answer(id: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const code = error instanceof LinkedPathError ? error.code : 'other';
      this.fail(id, code, error instanceof Error ? error.message : String(error));
    }
  }

  private fail(id: string, code: FailureCode, message: string): void {
    this.post({ type: 'failed', id, code, message });
  }

  private post(message: Reply): void {
    if (this.closed) return;
    this.view.post({ v: PROTOCOL_VERSION, ...message } as HostMessage);
  }
}

/** With `\n` alone: VS Code writes the line breaks of the document. */
function lines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}
