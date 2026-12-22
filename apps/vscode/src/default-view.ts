/** What is known when VS Code is about to show a diagram. */
export interface Opening {
  /** The setting `cartouche.defaultView`. */
  readonly view: string;
  /** A command of the extension asked for this diagram. */
  readonly asked: boolean;
  /** The text of the file is, or just was, shown in the same group: the user switches. */
  readonly fromText: boolean;
  /** The document has unsaved changes, as when the diagram comes back to keep one. */
  readonly unsaved: boolean;
}

/** Whether the text is to be shown instead of the diagram. */
export function opensAsText({ view, asked, fromText, unsaved }: Opening): boolean {
  return view === 'text' && !asked && !fromText && !unsaved;
}
