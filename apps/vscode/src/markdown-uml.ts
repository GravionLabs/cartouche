import { markdownIt } from '@gravionlabs/cartouche-markdown';
import type MarkdownItClass from 'markdown-it';
import { kindRegistry } from './kinds';

/** An instance of markdown-it: the preview hands one over. */
export type MarkdownIt = InstanceType<typeof MarkdownItClass>;

export interface UmlPluginOptions {
  /** The folders of the workspace; only files inside them are read. */
  folders(): readonly string[];
}

/** What the Markdown preview of VS Code passes along with the text. */
interface PreviewEnv {
  currentDocument?: { scheme?: string; fsPath?: string };
}

/**
 * Draws the diagrams of the Markdown preview, of every kind of the extension;
 * `media/markdown.css` shows the picture that fits the theme.
 */
export function umlPlugin(md: MarkdownIt, options: UmlPluginOptions): MarkdownIt {
  return markdownIt(md, {
    registry: kindRegistry,
    folders: () => options.folders(),
    page: (env) => {
      const document = (env as PreviewEnv | undefined)?.currentDocument;
      // An untitled document has no folder of its own.
      return document?.scheme === 'file' ? document.fsPath : undefined;
    },
    place: 'the workspace',
  });
}
