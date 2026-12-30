// Mostly copied from Ariadne (https://github.com/GravionLabs/ariadne): packages/masstransit/src/parser.ts, and
// `firstSyntaxError` from packages/masstransit/src/ast.ts, at commit 21110058068aa87aa72a8727f364d83034a9b2bf.
// New here: any grammar, trees that are freed after reading, and no recursion in `firstSyntaxError`.

import type { Node } from 'web-tree-sitter';

/** A node of a syntax tree (tree-sitter). */
export type SyntaxNode = Node;

/** Turns the source text of one language into a syntax tree. */
export interface CodeParser {
  /**
   * Gives the root of the tree to `read` and returns its result. The tree lives in the memory of the
   * WebAssembly and is freed afterwards, so the result must not hold a node.
   */
  parse<T>(source: string, read: (root: SyntaxNode) => T): T;
}

export interface CodeParserOptions {
  /** The grammar of the language as WebAssembly: a URL or path to fetch or read, or its bytes. */
  readonly grammar: string | Uint8Array;
  /**
   * The tree-sitter runtime, `web-tree-sitter.wasm`. Without it the runtime looks next to its own
   * script, which works in Node but not once a bundler has moved the script.
   */
  readonly runtime?: string | Uint8Array;
}

/**
 * Loads tree-sitter and a grammar. Both are WebAssembly, the grammar of C# about 5 MB, so load them
 * only when a file is about to be read.
 */
export async function createParser({ grammar, runtime }: CodeParserOptions): Promise<CodeParser> {
  const { Parser, Language } = await import('web-tree-sitter');
  await Parser.init(
    runtime instanceof Uint8Array
      ? { wasmBinary: runtime }
      : runtime
        ? { locateFile: () => runtime }
        : {},
  );
  const language = await Language.load(grammar);
  const parser = new Parser();
  parser.setLanguage(language);
  return {
    parse(source, read) {
      // Otherwise a parse that failed halfway is continued with this source.
      parser.reset();
      const tree = parser.parse(source);
      if (!tree) throw new Error('The parser gave no syntax tree');
      try {
        return read(tree.rootNode);
      } finally {
        tree.delete();
      }
    },
  };
}

/** The line of a node, counted from 1. */
export const lineOf = (node: SyntaxNode): number => node.startPosition.row + 1;

/** The first syntax error in source order: a node tree-sitter could not read, or one it had to invent. */
export function firstSyntaxError(root: SyntaxNode): SyntaxNode | undefined {
  const open = [root];
  for (let node = open.pop(); node; node = open.pop()) {
    if (node.isError || node.isMissing) return node;
    if (node.hasError) open.push(...node.children.reverse());
  }
  return undefined;
}
