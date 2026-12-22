// What `cartouche convert` reads besides its own two forms: files of other tools, through the
// importers of the kinds.

import {
  DiagramFormatError,
  type KindRegistry,
  type SourceRange,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

const MARKDOWN = /\.(md|markdown)$/i;

/** Whether the name is one of a file to import, which is not a diagram of Cartouche. */
export function isImported(name: string, registry: KindRegistry = kindRegistry): boolean {
  return MARKDOWN.test(name) || importerOf(name, registry) !== undefined;
}

/** A diagram of Cartouche in YAML, and what the user should know about the reading. */
export interface ImportedDocument {
  readonly yaml: string;
  readonly notes: readonly string[];
}

/**
 * The diagram of a Mermaid file, or of the Mermaid block of a Markdown file.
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
  const found = importerOf(markdown ? 'block.mmd' : name, registry);
  if (!found) throw new DiagramFormatError(`There is no importer for "${name}".`);
  const { model, notes } = await found.importer.import([
    { name, content: markdown ? mermaidBlock(content) : content },
  ]);
  return { yaml: found.kind.serialize(model), notes };
}

function importerOf(name: string, registry: KindRegistry) {
  const lower = name.toLowerCase();
  for (const kind of registry.all()) {
    // A pattern is `*` and an ending.
    const importer = kind.importers?.find(({ filePatterns }) =>
      filePatterns.some((pattern) => lower.endsWith(pattern.slice(1))),
    );
    if (importer) return { kind, importer };
  }
  return undefined;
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
