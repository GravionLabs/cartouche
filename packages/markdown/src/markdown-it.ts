// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import type { KindRegistry } from '@gravionlabs/cartouche-format';
import { drawDiagram } from './diagram';
import { readFileInside, resolveLink } from './files';
import { fenceLanguages } from './languages';

// The parts of markdown-it that the plugin uses, as types of its own: no declaration needs
// `@types/markdown-it`. They are methods, whose parameters TypeScript compares loosely enough for the
// real, larger types to fit.
interface Token {
  readonly attrs: unknown;
  readonly info: string;
  readonly content: string;
  attrGet(name: string): string | number | null;
}

interface Renderer {
  renderAttrs(token: Pick<Token, 'attrs'>): string;
  renderToken(tokens: Token[], index: number, options: unknown): string;
}

type RenderRule = {
  rule(tokens: Token[], index: number, options: unknown, env: unknown, self: Renderer): string;
}['rule'];

interface MarkdownItInstance {
  readonly renderer: { readonly rules: { [name: string]: RenderRule | undefined } };
  readonly utils: { escapeHtml(text: string): string };
}

export interface MarkdownItOptions {
  /** The kinds that are drawn; the names of their files say which fences and links are diagrams. */
  readonly registry: KindRegistry;
  /** The folders whose files may be read, as absolute paths; nothing outside of them is. */
  folders(): readonly string[];
  /** The file of the page, from the `env` of the rendering; `undefined` for a page without one. */
  page(env: unknown): string | undefined;
  /** What the folders are called in the message about a file that cannot be read: `the workspace`. */
  readonly place: string;
}

// A scheme has two characters at least, so that a drive of Windows is a path.
const REMOTE = /^([a-z][a-z0-9+.-]+:|\/\/)/i;
/** Far more than a page holds, so that no diagram of a page is drawn again. */
const CACHE_SIZE = 200;

/**
 * Draws diagrams in Markdown: a fence such as ` ```flow ` holds the YAML (its `kind` says which diagram
 * it is), an image link to a file such as `*.flow.yaml` shows that file. A diagram that cannot be read
 * is a short message in its place.
 *
 * The picture is an `<img>` with a `data:` URI: nothing in it can run or load anything, and its ids
 * and styles cannot reach the page. There is one for light and one for dark themes; the stylesheet of
 * the page shows the one that fits.
 */
export function markdownIt<T extends MarkdownItInstance>(md: T, options: MarkdownItOptions): T {
  const languages = fenceLanguages(options.registry);
  const isDiagramFile = (link: string) =>
    languages.some((language) => link.toLowerCase().endsWith(`.${language}.yaml`));

  // A preview renders again with every key typed; an unchanged diagram is not drawn again.
  const cache = new Map<string, string>();
  const render = (text: string): string => {
    let html = cache.get(text);
    if (html === undefined) {
      html = diagramHtml(md, text, options.registry);
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    } else {
      // The one used last is the last to go.
      cache.delete(text);
    }
    cache.set(text, html);
    return html;
  };

  const { rules } = md.renderer;
  const fence = rules['fence'];
  rules['fence'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    if (languages.includes(token.info.trim().split(/\s+/)[0]!)) {
      // The attributes carry the line of the source, for scrolling along with the editor.
      return `<div${self.renderAttrs(token)}>${render(token.content)}</div>\n`;
    }
    return fence ? fence(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
  };

  const image = rules['image'];
  rules['image'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    // VS Code rewrites `src` for its webview before this rule runs and keeps the link in `data-src`.
    const source = token.attrGet('data-src') ?? token.attrGet('src') ?? '';
    const link = decode(String(source).split(/[?#]/)[0]!);
    if (!isDiagramFile(link) || REMOTE.test(link)) {
      return image ? image(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
    }
    const folders = options.folders();
    const file = resolveLink(link, folders, options.page(env));
    const text = file === undefined ? undefined : readFileInside(file, folders);
    if (text === undefined) {
      return problemHtml(md, `Diagram: ${link} cannot be read from ${options.place}.`);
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
function problemHtml(md: MarkdownItInstance, message: string): string {
  return `<span class="cartouche-diagram cartouche-diagram-error">${md.utils.escapeHtml(message)}</span>`;
}

function diagramHtml(md: MarkdownItInstance, text: string, registry: KindRegistry): string {
  const drawn = drawDiagram(text, registry);
  if ('message' in drawn) {
    const line = drawn.line === undefined ? '' : `, line ${drawn.line}`;
    return problemHtml(md, `Diagram${line}: ${drawn.message}`);
  }
  const pictures = (['light', 'dark'] as const).map(
    (theme) =>
      `<img class="cartouche-diagram-${theme}" src="${drawn[theme]}" alt="${drawn.alternative}">`,
  );
  return `<span class="cartouche-diagram">${pictures.join('')}</span>`;
}
