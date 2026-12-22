// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/code-editor.ts.

import { CSP_NONCE, inject, InjectionToken } from '@angular/core';
import type { SourceRange } from '@gravionlabs/cartouche-format';

/** The text editor of the source panel. Hides the library, so that tests can do without it. */
export interface CodeEditor {
  /** Replaces the text from outside, keeping cursor and scroll position where it can. */
  setText(text: string): void;
  /** Marks a problem at a place (1-based), or removes the mark with `null`. */
  showError(error: { message: string; line: number; column: number } | null): void;
  /** Highlights parts of the text; the cursor stays. */
  mark(ranges: readonly SourceRange[]): void;
  scrollTo(range: SourceRange): void;
  /** Puts the cursor at a place (1-based), scrolls there and focuses the editor. */
  reveal(line: number, column: number): void;
  destroy(): void;
}

/**
 * Sent to the focused element to undo or redo in it, with `'undo'` or `'redo'` as detail. A code
 * editor around the element answers with its own history and cancels the event.
 */
export const HISTORY_EVENT = 'cx-history';

export interface CodeEditorOptions {
  readonly text: string;
  /** Undo and redo of the panel, and their keys; on by default. */
  readonly history?: boolean;
  /** The user changed the text. */
  onChange(text: string): void;
  /** The user moved the cursor without changing the text (1-based). */
  onCursor(line: number, column: number): void;
  onBlur(): void;
  /** The nonce for the styles the editor adds to the page. */
  readonly nonce?: string;
  /** Whether a key of the history may act: not when the native menu has just run its command. */
  claimKey?(id: 'undo' | 'redo'): boolean;
}

export type CodeEditorFactory = (
  parent: HTMLElement,
  options: CodeEditorOptions,
) => Promise<CodeEditor>;

/** Creates the editor; CodeMirror is loaded with the first one. */
export const CODE_EDITOR_FACTORY = new InjectionToken<CodeEditorFactory>('CodeEditorFactory', {
  providedIn: 'root',
  factory: () => {
    // A page with a content security policy lets in only styles with its nonce (the webview of VS Code).
    const nonce = inject(CSP_NONCE, { optional: true }) ?? undefined;
    return (parent, options) =>
      import('./codemirror-editor').then((m) =>
        m.createCodeMirrorEditor(parent, { ...options, nonce }),
      );
  },
});

/**
 * The smallest single edit that turns `from` into `to`: the common start and end are kept, so a
 * cursor outside the changed part is not disturbed.
 */
export function minimalChange(
  from: string,
  to: string,
): { from: number; to: number; insert: string } {
  let start = 0;
  const shortest = Math.min(from.length, to.length);
  while (start < shortest && from[start] === to[start]) start++;
  let endFrom = from.length;
  let endTo = to.length;
  while (endFrom > start && endTo > start && from[endFrom - 1] === to[endTo - 1]) {
    endFrom--;
    endTo--;
  }
  return { from: start, to: endFrom, insert: to.slice(start, endTo) };
}
