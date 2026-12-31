import type { AnnotationSupport } from './annotations';
import type { DocumentPath } from './errors';
import type { Finding } from './finding';
import type { Point, Rect } from './point';

// An element id is whatever a kind calls an element, unique among all elements of a model: nodes and
// lines share one name space. The shell never looks inside one; it need not be an id of the file.

/** What the shell needs to know of a layout; a kind adds what its own canvas needs. */
export interface DiagramLayout {
  /** The smallest rectangle around the diagram. */
  readonly bounds: Rect;
  /** The rectangle of each element, by its id. */
  readonly elements: ReadonlyMap<string, Rect>;
  /** The places of the notes and frames, whose rectangles are also in `elements`; absent without any. */
  readonly annotations?: AnnotationLayout;
}

/** Where the notes and frames of a diagram are drawn, by their ids. */
export interface AnnotationLayout {
  /** Those with a known element, in the order of the file. */
  readonly frames: ReadonlyMap<string, FramePlace>;
  readonly notes: ReadonlyMap<string, Rect>;
  /** The line of each note with a known target, from the border of the note to the target. */
  readonly lines: ReadonlyMap<string, readonly Point[]>;
}

export interface FramePlace {
  readonly box: Rect;
  /** The room of its name, which is cut to it. */
  readonly name?: Rect;
}

export interface SvgOptions {
  /**
   * `light` when not set. `auto` is one drawing with the colors of both, which is dark where
   * `prefers-color-scheme` is and light everywhere else, also in a program that does not know it. A
   * kind without a dark drawing draws its light one.
   */
  readonly theme?: 'light' | 'dark' | 'auto';
  /**
   * `none` leaves out the background behind the drawing, so that what the SVG lies on shows
   * through; without it the drawing has the background of its theme. What keeps lines from
   * running through a text or a marker stays in both.
   */
  readonly background?: 'none';
  /** Put before every `id` in the SVG, so that several drawings on one page do not clash. */
  readonly idPrefix?: string;
}

/** A file that an exporter writes. */
export interface OutputFile {
  readonly name: string;
  readonly mediaType: string;
  readonly content: string | Uint8Array;
}

export interface ExportOptions {
  /** The name of the document's file without extensions, to name the files after. */
  readonly baseName: string;
}

export interface Exporter<T> {
  readonly id: string;
  /** For menus. */
  readonly label: string;
  export(model: T, options: ExportOptions): readonly OutputFile[] | Promise<readonly OutputFile[]>;
}

/** A file that an importer reads. */
export interface InputFile {
  readonly name: string;
  readonly content: string;
}

export interface Imported<T> {
  readonly model: T;
  /** What the user should know about the reading, e.g. what was converted. */
  readonly notes: readonly string[];
}

export interface Importer<T> {
  readonly id: string;
  /** For menus. */
  readonly label: string;
  /** The names of the files it reads, e.g. `*.sql`; each `*` stands for any text. */
  readonly filePatterns: readonly string[];
  /**
   * The files picked in one go are one document: `accepts` and `import` get all of them that the
   * importer reads, in the order they were picked. Without it, each file is a document of its own.
   */
  readonly together?: boolean;
  /**
   * Whether the content is what this importer reads; it tells apart importers with the same
   * `filePatterns`. Without it, only the name of a file counts, but for a name that a diagram can
   * have too (`.yaml`, `.yml`, `.json`): there an importer counts only when this says yes.
   */
  accepts?(files: readonly InputFile[]): boolean;
  import(files: readonly InputFile[]): Imported<T> | Promise<Imported<T>>;
}

/** A field of a changed element with its two values; `null` for a value that is not set. */
export interface FieldChange {
  readonly field: string;
  readonly old: unknown;
  readonly new: unknown;
}

/** One element that two models of a diagram differ in. */
export interface ElementChange {
  readonly change: 'added' | 'removed' | 'changed';
  /** What it is, in the kind's words, e.g. `class` or `message`; `diagram` for the diagram itself. */
  readonly element: string;
  /** What a reader knows it by. */
  readonly name: string;
  /**
   * Its element id, that of the old model for a removed one. A part of an element, such as a member
   * of a class, has the id of that element; the diagram itself has none.
   */
  readonly id?: string;
  /** For `changed` only. */
  readonly fields?: readonly FieldChange[];
}

export interface DiffOptions {
  /** Lists changed positions and sizes as fields; without it they are only counted. */
  readonly positions?: boolean;
}

export interface DiagramDiff {
  readonly changes: readonly ElementChange[];
  /** The number of elements in both models whose position or size differs. */
  readonly positionsChanged: number;
}

/** What stands at a path that a document names. A host leaves out what it cannot tell. */
export type LinkedFile =
  | { readonly found: false }
  /** `kind` is absent for what is no diagram. */
  | { readonly found: true; readonly kind?: string };

/** The other files that a model names. It reads none: whoever asks looks them up in between. */
export interface LinkedFileSupport<T> {
  /** The relative paths, each once, as the document has them. */
  paths(model: T): readonly string[];
  /** The findings about the files, by their paths; none for a path that `files` does not have. */
  findings(model: T, files: ReadonlyMap<string, LinkedFile>): readonly Finding[];
}

/**
 * The part of a kind of diagram that needs no framework (ADR 0003). The model `T` is immutable;
 * whoever holds it through this contract compares it by identity and never looks inside.
 *
 * It is there to be called, as `kindRegistry` gives it, not to be implemented outside Cartouche: a
 * minor version may add members.
 */
export interface DiagramKind<T, L extends DiagramLayout = DiagramLayout> {
  /** The value of the field `kind` of its documents. */
  readonly id: string;
  /** For menus and dialogs. */
  readonly label: string;
  /** For dialogs only, never to choose the reader. */
  readonly filePatterns: readonly string[];
  /**
   * Whether a document without the field `kind` is one of this kind, judged by its content
   * (ADR 0002, rule 5). Only for formats older than Cartouche.
   */
  claims?(document: unknown): boolean;

  create(name: string): T;
  /** @throws DiagramFormatError */
  parse(text: string): Imported<T>;
  serialize(model: T): string;
  validate(model: T): readonly Finding[];
  layout(model: T): L;

  pathOf(model: T, elementId: string): DocumentPath | undefined;
  elementAt(model: T, path: DocumentPath): string | undefined;
  /**
   * The element ids in `to`, a newer model of the same document, of the elements that `ids` name in
   * `from`. An element that is gone, or cannot be told from another for sure, is left out. For a
   * kind whose ids do not all hold across models; without it, an id names the same element in each.
   */
  carry?(from: T, to: T, ids: readonly string[]): readonly string[];
  /** The notes and frames of a model; absent for a kind that has none. */
  readonly annotations?: AnnotationSupport<T>;
  /** Absent for a kind whose documents name no other files. `validate` says nothing about these. */
  readonly linkedFiles?: LinkedFileSupport<T>;
  /** What differs between two models, the elements matched by their ids. */
  diff?(from: T, to: T, options?: DiffOptions): DiagramDiff;
  /**
   * One picture of both models, with what was added, removed and changed marked. Without a
   * difference it is the `svg` of `to`.
   */
  diffSvg?(from: T, to: T, options: SvgOptions): string;
  /**
   * The part of the model that the elements `ids` select, as a smaller model to draw alone, or
   * `undefined` when they select nothing that can be drawn by itself. The model is not changed.
   */
  part?(model: T, ids: readonly string[]): T | undefined;

  svg(model: T, options: SvgOptions): string;
  readonly exporters: readonly Exporter<T>[];
  readonly importers?: readonly Importer<T>[];
}
