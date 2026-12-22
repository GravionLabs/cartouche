// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/webview-html.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

export interface WebviewHtmlOptions {
  /** `webview.cspSource`: the files of the extension. */
  readonly cspSource: string;
  readonly nonce: string;
  /** Where the files of the webview are served from (`asWebviewUri`), with or without `/`. */
  readonly baseUri: string;
}

/**
 * Nothing from the network, scripts and `<style>` elements only with the nonce or, for style sheets,
 * from the extension itself. Modules that a script with the nonce imports are allowed by it.
 *
 * `style` attributes are allowed, as f-flow needs them: it copies the arrowheads of the connections
 * into their `<defs>` with `innerHTML`, with a `style` attribute that shows the copy.
 */
export function contentSecurityPolicy({ cspSource, nonce }: WebviewHtmlOptions): string {
  return [
    "default-src 'none'",
    `img-src ${cspSource} data:`,
    `font-src ${cspSource}`,
    `style-src ${cspSource} 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
  ].join('; ');
}

/**
 * The `index.html` of the Angular build made ready for the webview: files are resolved against the
 * webview URI of the folder, every script and module preload carries the nonce, `ngCspNonce` lets
 * Angular add its styles, and the policy goes first in the head.
 */
export function webviewHtml(indexHtml: string, options: WebviewHtmlOptions): string {
  const base = options.baseUri.endsWith('/') ? options.baseUri : `${options.baseUri}/`;
  const policy = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(options)}">`;
  const nonce = `nonce="${options.nonce}"`;
  return indexHtml
    .replace(/<base\s+href="[^"]*"\s*\/?>/i, '')
    .replace(/<head>/i, `<head>\n    ${policy}\n    <base href="${base}">`)
    .replace(/<script\b/gi, `<script ${nonce}`)
    .replace(/<link\s+rel="modulepreload"/gi, `<link ${nonce} rel="modulepreload"`)
    .replace(/<cxv-root\b/i, `<cxv-root ngCspNonce="${options.nonce}"`);
}
