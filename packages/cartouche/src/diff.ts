// What `cartouche diff` says and draws. It asks the kind of the documents to compare them and names no kind.

import {
  type DiagramDiff,
  DiagramFormatError,
  type DiffOptions,
  type KindRegistry,
  openDocument,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';
import { lintDocument } from './lint';

/** Why two documents cannot be compared; the message is complete, for standard error. */
export class DiffError extends Error {}

export interface DiffInput {
  /** As the command names it in messages. */
  readonly file: string;
  readonly text: string;
}

/** The result, as `--format json` prints it. */
export interface DocumentDiff extends DiagramDiff {
  /** The kind of both documents. */
  readonly kind: string;
}

/** @throws DiffError */
export function diffDocuments(
  before: DiffInput,
  after: DiffInput,
  options: DiffOptions = {},
  registry: KindRegistry = kindRegistry,
): DocumentDiff {
  const { kind, from, to } = openBoth(before, after, registry);
  if (!kind.diff)
    throw new DiffError(`cartouche: Diagrams of the kind "${kind.id}" cannot be compared.`);
  return { kind: kind.id, ...kind.diff(from, to, options) };
}

/** The picture of a comparison. */
export interface DiffDrawing {
  readonly svg: string;
  /** Whether there is a difference, as {@link diffDocuments} counts it. */
  readonly differs: boolean;
}

/** @throws DiffError */
export function drawDocumentDiff(
  before: DiffInput,
  after: DiffInput,
  options: SvgOptions = {},
  registry: KindRegistry = kindRegistry,
): DiffDrawing {
  const { kind, from, to } = openBoth(before, after, registry);
  if (!kind.diff || !kind.diffSvg) {
    throw new DiffError(
      `cartouche: A comparison of diagrams of the kind "${kind.id}" cannot be drawn.`,
    );
  }
  const { changes, positionsChanged } = kind.diff(from, to);
  return {
    svg: kind.diffSvg(from, to, options),
    differs: changes.length > 0 || positionsChanged > 0,
  };
}

/** Both documents, of one kind. */
function openBoth(before: DiffInput, after: DiffInput, registry: KindRegistry) {
  const open = ({ file, text }: DiffInput) => {
    try {
      return openDocument(text, registry);
    } catch (error) {
      if (!(error instanceof DiagramFormatError)) throw error;
      // The same line as `lint` prints for it.
      const lines = lintDocument(text, registry).map(
        ({ line, column, severity, code, message }) =>
          `${file}:${line}:${column}: ${severity} ${code}: ${message}`,
      );
      throw new DiffError(lines.join('\n'));
    }
  };
  const from = open(before);
  const to = open(after);
  const { kind } = from;
  if (to.kind.id !== kind.id) {
    throw new DiffError(
      `cartouche: "${before.file}" is a ${kind.label} and "${after.file}" a ${to.kind.label}; only diagrams of one kind are compared.`,
    );
  }
  return { kind, from: from.model, to: to.model };
}

/** One line per changed element, and one for the positions when they are not listed. */
export function diffLines(
  { changes, positionsChanged }: DiagramDiff,
  positions: boolean,
): string[] {
  const value = (held: unknown) => (held === null ? '(none)' : JSON.stringify(held));
  const lines = changes.map(({ change, element, name, fields }) => {
    const details = fields
      ?.map((field) => `${field.field} ${value(field.old)} → ${value(field.new)}`)
      .join(', ');
    return `${change} ${element} ${value(name)}${details ? `: ${details}` : ''}`;
  });
  if (!positions && positionsChanged > 0) {
    lines.push(`${positionsChanged} position${positionsChanged === 1 ? '' : 's'} changed`);
  }
  return lines;
}
