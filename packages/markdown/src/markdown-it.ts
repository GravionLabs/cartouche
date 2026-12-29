// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import type { Pictures } from './diagram';
import { pageDiagrams, type PageOptions, type Shown } from './page';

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

export interface MarkdownItOptions extends PageOptions {
  /** The file of the page, from the `env` of the rendering; `undefined` for a page without one. */
  page(env: unknown): string | undefined;
}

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
  const diagrams = pageDiagrams(options);
  const isDiagramFence = ({ type, info }: Token) => type === 'fence' && diagrams.isFence(info);

  const { rules } = md.renderer;
  const fence = rules['fence'];
  rules['fence'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    if (isDiagramFence(token)) {
      const number = tokens.slice(0, index + 1).filter(isDiagramFence).length;
      const html = shownHtml(md, diagrams.fence(token.content, number, options.page(env)));
      // The attributes carry the line of the source, for scrolling along with the editor.
      return `<div${self.renderAttrs(token)}>${html}</div>\n`;
    }
    return fence ? fence(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
  };

  const image = rules['image'];
  rules['image'] = (tokens, index, opts, env, self) => {
    const token = tokens[index]!;
    // VS Code rewrites `src` for its webview before this rule runs and keeps the link in `data-src`.
    const address = token.attrGet('data-src') ?? token.attrGet('src') ?? '';
    const shown = diagrams.link(String(address), options.page(env));
    if (shown) return shownHtml(md, shown);
    return image ? image(tokens, index, opts, env, self) : self.renderToken(tokens, index, opts);
  };
  return md;
}

/** Without the braces of a template of Vue: VitePress compiles a page as one. */
function escapeBraces(html: string): string {
  return html.replaceAll('{', '&#123;').replaceAll('}', '&#125;');
}

// Spans, as an image stands inside a paragraph.
function shownHtml(md: MarkdownItInstance, shown: Shown): string {
  if (!('message' in shown)) return picturesHtml(shown);
  return `<span class="cartouche-diagram cartouche-diagram-error">${escapeBraces(md.utils.escapeHtml(shown.message))}</span>`;
}

function picturesHtml(drawn: Pictures): string {
  const alternative = escapeBraces(drawn.alternative);
  const pictures = (['light', 'dark'] as const).map(
    (theme) =>
      `<img class="cartouche-diagram-${theme}" src="${drawn[theme]}" alt="${alternative}">`,
  );
  return `<span class="cartouche-diagram">${pictures.join('')}</span>`;
}
