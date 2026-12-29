// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import type { KindRegistry } from '@gravionlabs/cartouche-format';
import { drawDiagram, type Pictures, type Problem } from './diagram';
import { readFileInside, resolveLink } from './files';
import { fenceLanguages } from './languages';

// The parts of markdown-it that the plugin uses, as types of its own: no declaration needs
// `@types/markdown-it`. They are methods, whose parameters TypeScript compares loosely enough for the
// real, larger types to fit.
interface Token {
  readonly type: string;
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

export interface MarkdownItInstance {
  readonly renderer: { readonly rules: { [name: string]: RenderRule | undefined } };
  readonly utils: { escapeHtml(text: string): string };
}

/** What a diagram without a picture does: a message in its place, or an error that ends the rendering. */
export type OnError = 'message' | 'throw';

export interface MarkdownItOptions {
  /** The kinds that are drawn; the names of their files say which fences and links are diagrams. */
  readonly registry: KindRegistry;
  /** The folders whose files may be read, as absolute paths; nothing outside of them is. */
  folders(): readonly string[];
  /** The file of the page, from the `env` of the rendering; `undefined` for a page without one. */
  page(env: unknown): string | undefined;
  /** What the folders are called in the message about a file that cannot be read: `the workspace`. */
  readonly place: string;
  /** Without it: `message`. */
  readonly onError?: OnError;
}

// A scheme has two characters at least, so that a drive of Windows is a path.
const REMOTE = /^([a-z][a-z0-9+.-]+:|\/\/)/i;
/** Far more than a page holds, so that no diagram of a page is drawn again. */
const CACHE_SIZE = 200;

/**
 * Draws diagrams in Markdown: a fence such as ` ```flow ` holds the YAML (its `kind` says which diagram
 * it is), an image link to a file such as `*.flow.yaml` shows that file. A diagram that cannot be read
 * is a short message in its place, or an error, as `onError` says.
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
  const cache = new Map<string, Pictures | Problem>();
  const draw = (text: string): Pictures | Problem => {
    let drawn = cache.get(text);
    if (drawn === undefined) {
      drawn = drawDiagram(text, options.registry);
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    } else {
      // The one used last is the last to go.
      cache.delete(text);
    }
    cache.set(text, drawn);
    return drawn;
  };

  /** The HTML of a diagram. `source` says which one of the page it is, for the error. */
  const show = (drawn: Pictures | Problem, source: () => string, env: unknown): string => {
    if (!('message' in drawn)) return picturesHtml(drawn);
    if (options.onError === 'throw') throw pageError(drawn, source(), options.page(env));
    return problemHtml(md, drawn);
  };

  const isDiagramFence = ({ type, info }: Token) =>
    type === 'fence' && languages.includes(info.trim().split(/\s+/)[0]!);

  const { rules } = md.renderer;
  const fence = rules['fence'];
  rules['fence'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    if (isDiagramFence(token)) {
      const source = () => `fence ${tokens.slice(0, index + 1).filter(isDiagramFence).length}`;
      const html = show(draw(token.content), source, env);
      // The attributes carry the line of the source, for scrolling along with the editor.
      return `<div${self.renderAttrs(token)}>${html}</div>\n`;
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
    const drawn =
      text === undefined
        ? { message: `${link} cannot be read from ${options.place}.` }
        : draw(text);
    return show(drawn, () => `link ${link}`, env);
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

/** The error for whoever builds the page; plain text, not escaped. */
function pageError({ message, line, cause }: Problem, source: string, page?: string): Error {
  const place = line === undefined ? '' : `, line ${line} of the diagram`;
  return new Error(`${page ?? 'Page without a file'}, diagram ${source}${place}: ${message}`, {
    cause,
  });
}

/** Without the braces of a template of Vue: VitePress compiles a page as one. */
function escapeBraces(html: string): string {
  return html.replaceAll('{', '&#123;').replaceAll('}', '&#125;');
}

// Spans, as an image stands inside a paragraph.
function problemHtml(md: MarkdownItInstance, { message, line }: Problem): string {
  const text = `Diagram${line === undefined ? '' : `, line ${line}`}: ${message}`;
  return `<span class="cartouche-diagram cartouche-diagram-error">${escapeBraces(md.utils.escapeHtml(text))}</span>`;
}

function picturesHtml(drawn: Pictures): string {
  const alternative = escapeBraces(drawn.alternative);
  const pictures = (['light', 'dark'] as const).map(
    (theme) =>
      `<img class="cartouche-diagram-${theme}" src="${drawn[theme]}" alt="${alternative}">`,
  );
  return `<span class="cartouche-diagram">${pictures.join('')}</span>`;
}
