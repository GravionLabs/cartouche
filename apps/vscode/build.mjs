// Bundles the extension host into `dist/extension.js` (CommonJS, as VS Code loads it). `ng build`
// then writes the webview into `dist/webview`.
import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  legalComments: 'none',
  sourcemap: true,
});
