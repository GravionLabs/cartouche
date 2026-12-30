import { utf8Length } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import { classDiagramOf, type CodeWarning, compareText, type ReadFile } from './class-diagram';
import { type Language, languageOf } from './languages';
import { type CodeModel, joinReadings } from './model';
import { type CodeParser, firstSyntaxError, lineOf } from './parser';

/** The limits of ADR 0993, and how often a file is read for the branches of its conditions. */
export const CODE_LIMITS = {
  maxFiles: 2_000,
  maxFileBytes: 2_000_000,
  maxTypes: 200,
  maxReadings: 32,
} as const;

/** The parser itself gives up, e.g. on code nested deeper than its stack. */
const PARSER_FAILED = 'The file or a part of it is left out: the parser cannot read it';

/** A file of source code, already read. */
export interface CodeFile {
  /** Its name in warnings; its end tells the language. */
  readonly path: string;
  readonly content: string;
}

export interface ImportCodeOptions {
  /** The name of the diagram. */
  readonly name: string;
  /** Without it {@link CODE_LIMITS}`.maxTypes`. */
  readonly maxTypes?: number;
  /** Leaves out the types and members that are not public. */
  readonly publicOnly?: boolean;
  /** Leaves out attributes and methods, but not the values of an enumeration. */
  readonly withoutMembers?: boolean;
  /** Adds a dependency to each type that only the methods of a class use. */
  readonly dependencies?: boolean;
  /**
   * Awaited before each file is parsed. Parsing blocks the program, so one with a user interface
   * yields here. What it throws ends the import.
   */
  readonly beforeFile?: () => Promise<void>;
}

export interface ImportedCode {
  readonly diagram: ClassDiagram;
  /** What is missing from the diagram, by file and line. */
  readonly warnings: readonly CodeWarning[];
}

/**
 * Loads the parser of a language, e.g. with `createParser`. Only the program knows where its
 * WebAssembly lies.
 */
export type LoadParser = (language: Language) => Promise<CodeParser>;

/**
 * A class diagram of the types in files of source code. It reads the syntax only, and the order of
 * the files does not matter. Broken code gives warnings, never an error.
 *
 * @throws TooManyTypesError when the files declare more types than `options.maxTypes`
 */
export async function importCode(
  files: readonly CodeFile[],
  { maxTypes = CODE_LIMITS.maxTypes, ...options }: ImportCodeOptions,
  loadParser: LoadParser,
): Promise<ImportedCode> {
  const parsers = new Map<string, CodeParser>();
  const warnings: CodeWarning[] = [];
  const read: ReadFile[] = [];
  const sorted = [...files].sort(
    (a, b) => compareText(a.path, b.path) || compareText(a.content, b.content),
  );
  for (const { path, content } of sorted) {
    await options.beforeFile?.();
    const language = languageOf(path);
    if (!language) {
      const message = 'The file is left out: its language is not one that is read';
      warnings.push({ path, line: 1, message });
      continue;
    }
    if (isTooLarge(content)) {
      const limit = `${CODE_LIMITS.maxFileBytes / 1_000_000} MB`;
      warnings.push({ path, line: 1, message: `The file is left out: it is larger than ${limit}` });
      continue;
    }
    let parser = parsers.get(language.id);
    if (!parser) {
      parser = await loadParser(language);
      parsers.set(language.id, parser);
    }
    const model = readFile(content, language, parser);
    read.push({ path, model });
    warnings.push(...model.notes.map(({ line, message }) => ({ path, line, message })));
  }

  const result = classDiagramOf(read, { ...options, maxTypes });
  return {
    diagram: result.diagram,
    warnings: [...warnings, ...result.warnings].sort(
      (a, b) => compareText(a.path, b.path) || a.line - b.line || compareText(a.message, b.message),
    ),
  };
}

function isTooLarge(content: string): boolean {
  const { maxFileBytes } = CODE_LIMITS;
  return content.length > maxFileBytes || utf8Length(content) > maxFileBytes;
}

/** One file, read again until every branch of its conditions was read. */
function readFile(content: string, language: Language, parser: CodeParser): CodeModel {
  const readings: CodeModel[] = [];
  const note = (line: number, message: string): void => {
    readings.push({ types: [], notes: [{ line, message }] });
  };
  let source = content;
  for (let count = 1; ; count++) {
    try {
      const next = parser.parse(source, (root) => {
        const error = firstSyntaxError(root);
        if (error) {
          note(lineOf(error), 'Syntax error: what is around it may be missing from the diagram');
        }
        readings.push(language.read(root));
        return language.nextBranches?.(source, root);
      });
      if (!next) break;
      if (count === CODE_LIMITS.maxReadings) {
        const message = `The conditions have more than ${CODE_LIMITS.maxReadings} branches: the rest of them is left out`;
        note(next.line, message);
        break;
      }
      source = next.source;
    } catch {
      note(1, PARSER_FAILED);
      break;
    }
  }
  return joinReadings(readings);
}
