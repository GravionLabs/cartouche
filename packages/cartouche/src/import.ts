// What `cartouche convert` reads besides its own two forms: files of other tools, through the
// importers of the kinds.

import {
  DiagramFormatError,
  type InputFile,
  type KindRegistry,
  type SourceRange,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

const MARKDOWN = /\.(md|markdown)$/i;

/** The endings that a diagram can have as well, so that the content decides. */
const DIAGRAM = /\.(ya?ml|json)$/i;

/** Whether the file is one to import, which is not a diagram of Cartouche. */
export function isImported(
  name: string,
  content: string,
  registry: KindRegistry = kindRegistry,
): boolean {
  return MARKDOWN.test(name) || importersOf({ name, content }, registry).length > 0;
}

/** A diagram of Cartouche in YAML, and what the user should know about the reading. */
export interface ImportedDocument {
  readonly yaml: string;
  readonly notes: readonly string[];
}

/**
 * The diagram of a file of another tool, or of the Mermaid block of a Markdown file.
 *
 * @throws DiagramFormatError with a range in the file, but for a Markdown file without exactly one
 *   block.
 */
export async function importDocument(
  name: string,
  content: string,
  registry: KindRegistry = kindRegistry,
): Promise<ImportedDocument> {
  const markdown = MARKDOWN.test(name);
  const files = [{ name, content: markdown ? mermaidBlock(content) : content }];
  const candidates = importersOf(
    markdown ? { ...files[0]!, name: 'block.mmd' } : files[0]!,
    registry,
  );
  if (candidates.length === 0) throw new DiagramFormatError(`There is no importer for "${name}".`);
  // The content tells apart importers of files with the same names; else the first says why not.
  const found =
    candidates.find(({ importer }) => importer.accepts?.(files) === true) ?? candidates[0]!;
  const { model, notes } = await found.importer.import(files);
  return { yaml: found.kind.serialize(model), notes };
}

function importersOf(file: InputFile, registry: KindRegistry) {
  const lower = file.name.toLowerCase();
  const ambiguous = DIAGRAM.test(file.name);
  return registry.all().flatMap((kind) =>
    (kind.importers ?? [])
      // A pattern is `*` and an ending.
      .filter(({ filePatterns }) =>
        filePatterns.some((pattern) => lower.endsWith(pattern.slice(1))),
      )
      .filter((importer) => !ambiguous || importer.accepts?.([file]) === true)
      .map((importer) => ({ kind, importer })),
  );
}

/**
 * The text of the one Mermaid block of a Markdown page. The lines before it are left empty, so that a
 * line of an error is one of the file.
 */
export function mermaidBlock(markdown: string): string {
  const lines = markdown.split(/\r\n|\r|\n/);
  const blocks: { readonly from: number; readonly to: number }[] = [];
  let open: { fence: string; mermaid: boolean; from: number } | undefined;
  const close = (to: number) => {
    if (open?.mermaid) blocks.push({ from: open.from, to });
    open = undefined;
  };
  lines.forEach((line, i) => {
    const [, fence, info = ''] = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!fence) return;
    if (!open) {
      const mermaid = /^[ \t]*\{?\.?mermaid(?![\w-])/i.test(info);
      open = { fence, mermaid, from: i + 1 };
    } else if (fence.startsWith(open.fence) && info.trim() === '') close(i);
  });
  // A block that is not closed runs to the end of the page.
  close(lines.length);

  const [block, ...more] = blocks;
  if (!block) throw new DiagramFormatError('The file has no Mermaid block.');
  if (more.length > 0) {
    throw new DiagramFormatError(
      `The file has ${blocks.length} Mermaid blocks; convert reads a file with exactly one.`,
    );
  }
  return [...Array<string>(block.from).fill(''), ...lines.slice(block.from, block.to)].join('\n');
}

/** `file:line:column: error format: message`, as `lint` prints a finding. */
export function importProblem(file: string, message: string, range?: SourceRange): string {
  return range
    ? `${file}:${range.line}:${range.column}: error format: ${message}`
    : `cartouche: ${file}: ${message}`;
}
