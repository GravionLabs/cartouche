import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const saga = (name: string) => here(`../../testdata/saga-kind/packages/${name}/src/index.ts`);

// The saga kind of testdata/saga-kind/ is outside every package: this says what its imports mean. The same
// is in `paths` of tsconfig.json.
export default defineConfig({
  resolve: {
    alias: {
      '@ariadne/core': saga('core'),
      '@ariadne/export': saga('export'),
      '@gravionlabs/cartouche-format': here('./src/index.ts'),
    },
    // Found from this package, not from the folder of the file that imports them.
    dedupe: ['yaml', '@dagrejs/dagre'],
  },
});
