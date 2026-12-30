import { defineConfig } from 'tsdown';

// The private packages of the workspace become part of the published one, their code and their types (ADR 0001).
// What npm has (dependencies) stays an import.
const ownPackages = [/^@gravionlabs\/cartouche-/];

const shared = {
  format: 'esm',
  target: 'es2022',
  // `eager`: the sources of the other packages are not listed in tsconfig.json, but their types are part of this one.
  dts: { tsc: { eager: true } },
  fixedExtension: false,
  deps: { alwaysBundle: ownPackages, onlyBundle: false },
} as const;

// The Angular wrapper of the viewer is not here: it needs `ngc` (tsconfig.angular.json).
export default defineConfig([
  {
    ...shared,
    entry: ['src/index.ts', 'src/cli.ts', 'src/markdown-it.ts', 'src/remark.ts'],
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
  },
  // The viewer runs in a browser, and its types need the DOM.
  {
    ...shared,
    entry: { 'viewer/index': '../viewer/src/index.ts' },
    platform: 'browser',
    tsconfig: '../viewer/tsconfig.json',
  },
]);
