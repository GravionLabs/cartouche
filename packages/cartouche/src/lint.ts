import {
  DiagramFormatError,
  type DocumentPath,
  type Finding,
  type KindRegistry,
  locatePath,
  openDocument,
  type Severity,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

/** A finding with its place in the text; line and column are 1-based. */
export interface LocatedFinding {
  readonly line: number;
  readonly column: number;
  readonly severity: Severity;
  /** The code of the rule; `format` for a text that is not a readable document. */
  readonly code: string;
  readonly message: string;
  readonly elementId?: string;
}

/**
 * What there is to say about the text of one document: why it cannot be read, or the findings of its
 * kind. The kind is the one the registry gives for the text.
 */
export function lintDocument(
  text: string,
  registry: KindRegistry = kindRegistry,
): readonly LocatedFinding[] {
  let opened: ReturnType<typeof openDocument>;
  try {
    opened = openDocument(text, registry);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    const { line, column } = error.range ?? position(text, error.path);
    return [{ line, column, severity: 'error', code: 'format', message: error.message }];
  }

  const { kind, model } = opened;
  return kind.validate(model).map((finding) => {
    const { severity, code, message, elementId } = finding;
    const path =
      pathIn(finding) ?? (elementId === undefined ? undefined : kind.pathOf(model, elementId));
    return {
      ...position(text, path ?? []),
      severity,
      code,
      message,
      ...(elementId !== undefined && { elementId }),
    };
  });
}

/** A kind may name the exact value a finding is about, which is closer than its element. */
function pathIn(finding: Finding & { readonly path?: DocumentPath }): DocumentPath | undefined {
  return finding.path;
}

/** Where the value at the path is; the start of the text when it cannot be told. */
function position(text: string, path: DocumentPath): { line: number; column: number } {
  const range = locatePath(text, path);
  return { line: range?.line ?? 1, column: range?.column ?? 1 };
}
