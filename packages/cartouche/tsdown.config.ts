import { defineConfig } from 'tsdown';

// The private packages of the workspace become part of the published one, their code and their types (ADR 0001).
// What npm has (dependencies) stays an import.
const ownPackages = [/^@gravionlabs\/cartouche-/];

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  // `eager`: the sources of the other packages are not listed in tsconfig.json, but their types are part of this one.
  dts: { tsc: { eager: true } },
  fixedExtension: false,
  deps: { alwaysBundle: ownPackages, onlyBundle: false },
});
