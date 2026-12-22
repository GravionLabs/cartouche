import type { DocumentPath } from './errors';
import type { Finding } from './finding';
import type { Rect } from './point';

// An element id is whatever a kind calls an element, unique among all elements of a model: nodes and
// lines share one name space. The shell never looks inside one; it need not be an id of the file.

/** What the shell needs to know of a layout; a kind adds what its own canvas needs. */
export interface DiagramLayout {
  /** The smallest rectangle around the diagram. */
  readonly bounds: Rect;
  /** The rectangle of each element, by its id. */
  readonly elements: ReadonlyMap<string, Rect>;
}

export interface SvgOptions {
  /** `light` when not set. A kind without a dark drawing draws its light one. */
  readonly theme?: 'light' | 'dark';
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
  /** The files it reads, for dialogs. */
  readonly filePatterns: readonly string[];
  import(files: readonly InputFile[]): Imported<T> | Promise<Imported<T>>;
}

/**
 * The part of a kind of diagram that needs no framework (ADR 0003). The model `T` is immutable;
 * whoever holds it through this contract compares it by identity and never looks inside.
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

  svg(model: T, options: SvgOptions): string;
  readonly exporters: readonly Exporter<T>[];
  readonly importers?: readonly Importer<T>[];
}
