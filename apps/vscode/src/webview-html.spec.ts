import { contentSecurityPolicy, webviewHtml } from './webview-html';

const options = { cspSource: 'https://ext', nonce: 'abc', baseUri: 'https://ext/webview' };

const index = `<!doctype html>
<html><head><base href="/"><link rel="stylesheet" href="styles.css"></head>
<body><cxv-root></cxv-root><link rel="modulepreload" href="a.js"><script src="main.js" type="module"></script></body></html>`;

describe('contentSecurityPolicy', () => {
  it('allows nothing from the network and no inline or evaluated scripts', () => {
    const policy = contentSecurityPolicy(options);

    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'nonce-abc'");
    expect(policy).not.toMatch(/unsafe-eval|wasm|http:|\*|connect-src/);
    // Only `style` attributes, which f-flow sets; `<style>` elements need the nonce.
    expect(policy.split('; ').filter((part) => part.includes('unsafe'))).toEqual([
      "style-src-attr 'unsafe-inline'",
    ]);
  });
});

describe('webviewHtml', () => {
  const html = webviewHtml(index, options);

  it('puts the policy first and resolves the files against the folder of the webview', () => {
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('stylesheet'));
    expect(html).toContain('<base href="https://ext/webview/">');
    expect(html).not.toContain('<base href="/">');
  });

  it('gives the nonce to scripts, module preloads and Angular', () => {
    expect(html).toContain('<script nonce="abc" src="main.js"');
    expect(html).toContain('<link nonce="abc" rel="modulepreload"');
    expect(html).toContain('<cxv-root ngCspNonce="abc">');
  });
});
