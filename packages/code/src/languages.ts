import { type NextBranches, nextBranches } from './csharp/branches';
import { readCSharp } from './csharp/read';
import type { CodeModel } from './model';
import type { SyntaxNode } from './parser';

/** A language that is read; a further one is one more entry in {@link LANGUAGES}. */
export interface Language {
  readonly id: string;
  /** For menus. */
  readonly label: string;
  /** Its files, for dialogs: `*` and the end of the name. */
  readonly filePatterns: readonly string[];
  /** The name of the file with its grammar, which the program loads for `createParser`. */
  readonly grammar: string;
  /** What a file declares, from the root of its syntax tree. */
  read(root: SyntaxNode): CodeModel;
  /**
   * For a grammar that reads one branch of a condition only: the source with the next branches, or
   * `undefined` when `root` was the last. Every place in the text has to stay.
   */
  nextBranches?(source: string, root: SyntaxNode): NextBranches | undefined;
}

export const LANGUAGES: readonly Language[] = [
  {
    id: 'csharp',
    label: 'C#',
    filePatterns: ['*.cs'],
    grammar: 'tree-sitter-c_sharp.wasm',
    read: readCSharp,
    nextBranches,
  },
];

export function languageOf(path: string): Language | undefined {
  const name = path.toLowerCase();
  return LANGUAGES.find(({ filePatterns }) =>
    filePatterns.some((pattern) => name.endsWith(pattern.slice(1))),
  );
}
