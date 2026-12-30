// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/yaml-diagnostics.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6. Finds the same as `cartouche lint`, which the
// extension may not import (ADR 0001), with the end of each place too. It reads no file: what stands at
// the paths that a document names (`linkedFiles` of a kind) is looked up by whoever asks.

import {
  DiagramFormatError,
  type DocumentPath,
  type Finding,
  type KindRegistry,
  type LinkedFile,
  locatePath,
  openDocument,
  type Severity,
  type SourceRange,
} from '@gravionlabs/cartouche-format';

/** Zero-based, like the ranges of VS Code. */
export interface ProblemRange {
  readonly line: number;
  readonly character: number;
  readonly endLine: number;
  readonly endCharacter: number;
}

export interface Problem {
  readonly severity: Severity;
  readonly message: string;
  /** The rule of a finding; `format` for a text that is not a readable document. */
  readonly code: string;
  readonly range: ProblemRange;
}

export interface DiagramCheck {
  /** What the text alone gives rise to. */
  readonly problems: readonly Problem[];
  /** The relative paths of the files that the document names, each once. */
  readonly paths: readonly string[];
  /** The problems with those files, by their paths; none for a path that `files` does not have. */
  readonly about: (files: ReadonlyMap<string, LinkedFile>) => readonly Problem[];
}

/** Everything `format` and the kind of the text have to say about it, with where it is. */
export function checkDiagramText(text: string, registry: KindRegistry): DiagramCheck {
  let opened: ReturnType<typeof openDocument>;
  try {
    opened = openDocument(text, registry);
  } catch (error) {
    // A bug in a reader must not leave the file looking sound.
    const message = error instanceof Error ? error.message : String(error);
    const range =
      error instanceof DiagramFormatError
        ? (error.range ?? locatePath(text, error.path))
        : undefined;
    const problem: Problem = {
      severity: 'error',
      code: 'format',
      message,
      range: problemRange(text, range),
    };
    return { problems: [problem], paths: [], about: () => [] };
  }

  const { kind, model } = opened;
  const problem = (finding: Finding & { readonly path?: DocumentPath }): Problem => {
    const { severity, code, message, elementId } = finding;
    // A kind may name the exact value a finding is about, which is closer than its element.
    const path =
      finding.path ?? (elementId === undefined ? undefined : kind.pathOf(model, elementId));
    const range = locatePath(text, path ?? []);
    return { severity, code, message, range: problemRange(text, range) };
  };
  return {
    problems: kind.validate(model).map(problem),
    paths: kind.linkedFiles?.paths(model) ?? [],
    about: (files) => kind.linkedFiles?.findings(model, files).map(problem) ?? [],
  };
}

/** A range in one line: an element is often a whole block, which would all be underlined. */
function problemRange(text: string, range: SourceRange | null | undefined): ProblemRange {
  const { line, column, endLine, endColumn } = range ?? {
    line: 1,
    column: 1,
    endLine: 1,
    endColumn: Number.MAX_SAFE_INTEGER,
  };
  const length = text.split('\n')[line - 1]?.replace(/\r$/, '').length ?? 0;
  const character = column - 1;
  const end = endLine === line ? Math.min(endColumn - 1, length) : length;
  return { line: line - 1, character, endLine: line - 1, endCharacter: Math.max(end, character) };
}
