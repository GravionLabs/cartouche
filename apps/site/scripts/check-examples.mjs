// node check-examples.mjs [<root of the repository>]: `checkExamples` of src/lib/examples.ts without a build of the
// site. Vite loads that TypeScript module and what it imports.
import { fileURLToPath } from 'node:url';
import { createViteServer } from 'vitest/node';

const site = fileURLToPath(new URL('..', import.meta.url));
const root = process.argv[2] ?? fileURLToPath(new URL('../../..', import.meta.url));

const server = await createViteServer({
  root: site,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { checkExamples } = await server.ssrLoadModule('/src/lib/examples.ts');
  console.log(`${checkExamples(root)} examples pass cartouche lint`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await server.close();
}
