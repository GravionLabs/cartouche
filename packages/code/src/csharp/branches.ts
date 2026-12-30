import { lineOf, type SyntaxNode } from '../parser';

export interface NextBranches {
  readonly source: string;
  /** The line of the first branch that is new in it, counted from 1. */
  readonly line: number;
}

/** An `#if` that is open while the directives are gone through. */
interface Condition {
  /** Where its line starts. */
  readonly start: number;
  /** The first `#elif` or `#else`: the grammar takes all up to `#endif` as one node and does not read it. */
  otherwise?: SyntaxNode;
  /** Whether a condition in the branch that was read has a branch left. */
  innerLeft: boolean;
}

/**
 * The source with the next branch of every `#if` in place of the one that `root` was read from, or
 * `undefined` when all were read. What is not read becomes spaces, so that every place stays.
 * A condition moves on only when those in its branch have no branch left.
 */
export function nextBranches(source: string, root: SyntaxNode): NextBranches | undefined {
  const parts: string[] = [];
  let written = 0;
  let line: number | undefined;
  const open: Condition[] = [];

  const close = (): void => {
    const condition = open.pop();
    if (!condition) return;
    const { start, otherwise, innerLeft } = condition;
    const directive = /^[ \t]*#[ \t]*(?:elif|else)/.exec(otherwise?.text ?? '')?.[0];
    if (otherwise && directive !== undefined && !innerLeft) {
      parts.push(
        source.slice(written, start),
        source.slice(Math.max(written, start), otherwise.startIndex).replace(/[^\r\n]/g, ' '),
        // `#elif X` becomes `#if   X`, and `#else` an `#if` of any condition.
        (directive.endsWith('elif') ? '#if' : '#if x').padEnd(directive.length),
      );
      written = otherwise.startIndex + directive.length;
      line ??= lineOf(otherwise);
    }
    const outer = open.at(-1);
    if (outer && (directive !== undefined || innerLeft)) outer.innerLeft = true;
  };

  for (const node of root.descendantsOfType(['preproc_if', 'preproc_else', 'preproc_endif'])) {
    if (node.type === 'preproc_if') {
      const start = source.lastIndexOf('\n', node.startIndex - 1) + 1;
      open.push({ start, innerLeft: false });
    } else if (node.type === 'preproc_endif') {
      close();
    } else {
      const condition = open.at(-1);
      if (condition) condition.otherwise ??= node;
    }
  }
  // Without their `#endif`.
  while (open.length > 0) close();

  if (line === undefined) return undefined;
  parts.push(source.slice(written));
  return { source: parts.join(''), line };
}
