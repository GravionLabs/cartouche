// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  DiagramFormatError,
  locatePath,
  openDocument,
  type SvgOptions,
} from '@gravionlabs/cartouche-format';
import type MarkdownItClass from 'markdown-it';
import { kindRegistry, yamlEnding } from './kinds';
import { readWorkspaceFile, resolveLink } from './paths';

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

/** A fence of one of these languages holds a diagram; its `kind` says which one. */
const FENCES = ['uml', 'er', 'c4'];
// A scheme has two characters at least, so that a drive of Windows is a path.
const REMOTE = /^([a-z][a-z0-9+.-]+:|\/\/)/i;
/** Far more than a page holds, so that no diagram of a page is drawn again. */
const CACHE_SIZE = 200;
const MAX_MESSAGE = 200;

/**
 * Draws diagrams in Markdown: a fence ` ```uml `, ` ```er ` or ` ```c4 ` holds the YAML, an image link
 * to a `*.uml.yaml`, `*.er.yaml` or `*.c4.yaml` file shows that file. A diagram that cannot be read is a
 * short message in its place.
 *
 * The picture is an `<img>` with a `data:` URI: nothing in it can run or load anything, and its ids
 * and styles cannot reach the page. There is one for light and one for dark themes;
 * `media/markdown.css` shows the one that fits.
 */
export function umlPlugin(md: MarkdownIt, options: UmlPluginOptions): MarkdownIt {
  // The preview renders again with every key typed; an unchanged diagram is not drawn again.
  const cache = new Map<string, string>();
  const render = (text: string): string => {
    let html = cache.get(text);
    if (html === undefined) {
      html = diagramHtml(md, text);
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    } else {
      // The one used last is the last to go.
      cache.delete(text);
    }
    cache.set(text, html);
    return html;
  };

  const fence = md.renderer.rules['fence'];
  md.renderer.rules['fence'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    if (FENCES.includes(token.info.trim().split(/\s+/)[0]!)) {
      // The attributes carry the line of the source, for scrolling along with the editor.
      return `<div${self.renderAttrs(token)}>${render(token.content)}</div>\n`;
    }
    return fence ? fence(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
  };

  const image = md.renderer.rules['image'];
  md.renderer.rules['image'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    // VS Code rewrites `src` for its webview before this rule runs and keeps the link in `data-src`.
    const source = token.attrGet('data-src') ?? token.attrGet('src') ?? '';
    const link = decode(String(source).split(/[?#]/)[0]!);
    if (!yamlEnding(link) || REMOTE.test(link)) {
      return image ? image(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
    }
    const document = (env as PreviewEnv | undefined)?.currentDocument;
    const folders = options.folders();
    // An untitled document has no folder of its own.
    const file = resolveLink(
      link,
      folders,
      document?.scheme === 'file' ? document.fsPath : undefined,
    );
    const text = file === undefined ? undefined : readWorkspaceFile(file, folders);
    if (text === undefined) {
      return problemHtml(md, `Diagram: ${link} cannot be read from the workspace.`);
    }
    return render(text);
  };
  return md;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

// Spans, as an image stands inside a paragraph.
function problemHtml(md: MarkdownIt, message: string): string {
  return `<span class="cartouche-uml cartouche-uml-error">${md.utils.escapeHtml(message)}</span>`;
}

function diagramHtml(md: MarkdownIt, text: string): string {
  try {
    const { kind, model } = openDocument(text, kindRegistry);
    const pictures = (['light', 'dark'] as const satisfies SvgOptions['theme'][]).map((theme) => {
      const svg = kind.svg(model, { theme });
      const source = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
      return `<img class="cartouche-uml-${theme}" src="${source}" alt="${alternative(svg)}">`;
    });
    return `<span class="cartouche-uml">${pictures.join('')}</span>`;
  } catch (error) {
    return problemHtml(md, problem(text, error));
  }
}

/** The name and the description of a drawing, which are escaped in it as an attribute needs them. */
function alternative(svg: string): string {
  const part = (tag: string) =>
    new RegExp(`<${tag} [^>]*>([^<]*)</${tag}>`).exec(svg)?.[1]?.trim() ?? '';
  return [part('title'), part('desc')].filter(Boolean).join('. ');
}

/** The first line of what is wrong, cut short, with the line of the diagram it is about. */
function problem(text: string, error: unknown): string {
  if (!(error instanceof DiagramFormatError)) return 'Diagram: it could not be drawn.';
  const line = error.range?.line ?? locatePath(text, error.path)?.line;
  // A syntax error names its place itself; it is said once, in front.
  const message = error.message.split('\n')[0]!.replace(/ at line \d+, column \d+$/, '');
  const short = message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)}…` : message;
  return `Diagram${line === undefined ? '' : `, line ${line}`}: ${short}`;
}
