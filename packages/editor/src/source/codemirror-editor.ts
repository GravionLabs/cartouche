// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// apps/web/src/app/editor/codemirror-editor.ts.

import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  undo,
} from '@codemirror/commands';
import { yaml } from '@codemirror/lang-yaml';
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import { Annotation, EditorState, StateEffect, StateField, Transaction } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import type { SourceRange } from '@gravionlabs/cartouche-format';
import { tags } from '@lezer/highlight';
import {
  type CodeEditor,
  type CodeEditorOptions,
  HISTORY_EVENT,
  minimalChange,
} from './code-editor';

/** Marks changes that come from outside, so they are not reported as the user's. */
const external = Annotation.define<boolean>();

const setMarks = StateEffect.define<readonly { from: number; to: number }[]>();
const marked = Decoration.mark({ class: 'cx-marked' });
const marks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    let next = value.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(setMarks)) continue;
      next = Decoration.set(
        effect.value.filter(({ from, to }) => to > from).map((r) => marked.range(r.from, r.to)),
        true,
      );
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** The colors are Helix tokens, so the editor follows the light and the dark theme. */
const theme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--h-text-color)',
    backgroundColor: 'var(--h-surface-card)',
    fontSize: '12.5px',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--h-font-family-mono)', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--h-primary-color)', padding: '8px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--h-primary-color)' },
  '.cm-gutters': {
    color: 'var(--h-text-muted-color)',
    backgroundColor: 'var(--h-surface-frame)',
    borderRight: '1px solid var(--h-content-border-color)',
  },
  // Translucent, so that the marks and the selection stay visible on the active line.
  '.cm-activeLine': {
    backgroundColor: 'color-mix(in srgb, var(--h-primary-color) 7%, transparent)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--h-surface-hover)',
    color: 'var(--h-text-color)',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--h-primary-color) 22%, transparent)',
  },
  '.cx-marked': { backgroundColor: 'var(--h-highlight-background)' },
  '.cm-matchingBracket': { backgroundColor: 'var(--h-surface-hover)', outline: 'none' },
});

const highlighting = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--h-primary-color)' },
  { tag: [tags.string, tags.content], color: 'var(--h-text-color)' },
  {
    tag: [tags.number, tags.bool, tags.null],
    color: 'light-dark(var(--h-amber-700), var(--h-amber-300))',
  },
  { tag: tags.comment, color: 'var(--h-text-muted-color)', fontStyle: 'italic' },
  { tag: [tags.separator, tags.punctuation, tags.meta], color: 'var(--h-text-muted-color)' },
]);

/** The CodeMirror implementation of {@link CodeEditor}. */
export function createCodeMirrorEditor(
  parent: HTMLElement,
  options: CodeEditorOptions,
): CodeEditor {
  // A binding that handles the key keeps it from the history bindings after it.
  const taken = (id: 'undo' | 'redo') => () => !(options.claimKey?.(id) ?? true);
  const historyKeys = [
    { key: 'Mod-z', run: taken('undo'), preventDefault: true },
    { key: 'Mod-y', mac: 'Mod-Shift-z', run: taken('redo'), preventDefault: true },
    { key: 'Mod-Shift-z', run: taken('redo'), preventDefault: true },
    ...historyKeymap,
  ];
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.text,
      extensions: [
        ...(options.nonce ? [EditorView.cspNonce.of(options.nonce)] : []),
        lineNumbers(),
        lintGutter(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        options.history === false ? [] : history(),
        indentOnInput(),
        bracketMatching(),
        yaml(),
        syntaxHighlighting(highlighting),
        marks,
        keymap.of([
          ...defaultKeymap,
          ...(options.history === false ? [] : historyKeys),
          indentWithTab,
        ]),
        theme,
        EditorView.contentAttributes.of({
          'aria-label': 'Diagram source (YAML)',
          spellcheck: 'false',
        }),
        EditorView.updateListener.of((update) => {
          if (update.transactions.some((t) => t.annotation(external))) return;
          if (update.docChanged) {
            options.onChange(update.state.doc.toString());
          } else if (update.selectionSet) {
            const { head } = update.state.selection.main;
            const line = update.state.doc.lineAt(head);
            options.onCursor(line.number, head - line.from + 1);
          }
        }),
        EditorView.domEventHandlers({
          blur: () => {
            options.onBlur();
          },
          // A dropped file is opened by the host, which listens on the page; CodeMirror would insert
          // its text here as well. `true` skips CodeMirror's own handler, the event still bubbles.
          drop: (event) => event.dataTransfer?.types.includes('Files') ?? false,
        }),
      ],
    }),
  });

  if (options.history !== false) {
    view.contentDOM.addEventListener(HISTORY_EVENT, (event) => {
      event.preventDefault();
      ((event as CustomEvent).detail === 'undo' ? undo : redo)(view);
    });
  }

  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);
  const lineAt = (line: number) =>
    view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines)));
  const offset = (line: number, column: number) => {
    const { from, length } = lineAt(line);
    return from + clamp(column - 1, length);
  };
  const span = ({ line, column, endLine, endColumn }: SourceRange) => {
    const from = offset(line, column);
    const to = offset(endLine, endColumn);
    // A block ends where the next line starts; that line break is not part of it.
    return { from, to: view.state.sliceDoc(from, to).trimEnd().length + from };
  };

  return {
    setText(text) {
      const current = view.state.doc.toString();
      if (text === current) return;
      view.dispatch({
        changes: minimalChange(current, text),
        // Undo in the panel takes back what was typed; other changes have the undo of the diagram.
        annotations: [external.of(true), Transaction.addToHistory.of(false)],
      });
    },
    showError(error) {
      if (!error) {
        view.dispatch(setDiagnostics(view.state, []));
        return;
      }
      const line = lineAt(error.line);
      const from = offset(error.line, error.column);
      view.dispatch(
        setDiagnostics(view.state, [
          // To the end of the line, so that the whole value is underlined.
          {
            from,
            to: Math.min(Math.max(from + 1, line.to), view.state.doc.length),
            severity: 'error',
            message: error.message,
          },
        ]),
      );
    },
    mark(ranges) {
      view.dispatch({ effects: setMarks.of(ranges.map(span)) });
    },
    scrollTo(range) {
      view.dispatch({ effects: EditorView.scrollIntoView(span(range).from, { y: 'nearest' }) });
    },
    reveal(line, column) {
      const at = offset(line, column);
      view.dispatch({
        selection: { anchor: at },
        effects: EditorView.scrollIntoView(at, { y: 'center' }),
      });
      view.focus();
    },
    destroy: () => view.destroy(),
  };
}
