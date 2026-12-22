// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram-yaml.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** The way to a value in a document: keys of mappings and indexes of lists, from the top. */
export type DocumentPath = readonly (string | number)[];

/** A range in a source text; lines and columns are 1-based, like the numbers in an editor. */
export interface SourceRange {
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
}

/** `['nodes', 2, 'name']` → `nodes[2].name`; the empty path is the document itself. */
export function formatPath(path: DocumentPath): string {
  return path
    .map((step, i) => (typeof step === 'number' ? `[${step}]` : i === 0 ? step : `.${step}`))
    .join('');
}

/** Thrown when a text is not a valid document; the message is shown to the user. */
export class DiagramFormatError extends Error {
  override readonly name: string = 'DiagramFormatError';
  /** The value the error is about; empty for the document as a whole. */
  readonly path: DocumentPath;
  /** Where in the text the error is, when only the reader of the text can know (a syntax error). */
  readonly range: SourceRange | undefined;

  constructor(message: string, path: DocumentPath = [], range?: SourceRange) {
    super(message);
    this.path = path;
    this.range = range;
  }
}

/** A document in a newer format version than this reader knows (ADR 0002, rule 18). */
export class DiagramVersionError extends DiagramFormatError {
  override readonly name = 'DiagramVersionError';

  constructor(
    message: string,
    readonly version: number,
  ) {
    super(message, ['version']);
  }
}
