// Builds the extension and packs it as `vsix/cartouche-vscode-<version>.vsix`.
//
//   pnpm --filter cartouche-vscode package [version] [--no-build] [--out <folder>]
//
// The version is major.minor.patch (VS Code takes nothing else); the default is the one in package.json,
// which is not changed. A 0.x version is packed as a pre-release. `--no-build` packs what is built.
//
// Three files of the package are written here and not committed: `icon.png` from the icon of Cartouche,
// `LICENSE` with both license texts (vsce takes one file) and `CHANGELOG.md`, which git-cliff makes from
// the Conventional Commits that touch the extension and the packages in it.
//
// A file over the size budget below is removed again, and the script fails.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createVSIX } from '@vscode/vsce';
import { writeIcon } from './icon.mjs';

/**
 * The most bytes the .vsix may have. Who installs the extension downloads all of it, and a dependency, font or
 * WebAssembly that is bundled by accident shows in its size only. It had 3.61 MB when this was set (2026-12-30),
 * with the parser of "Class Diagram from Code…" (tree-sitter and the grammar of C#): about 20 % are left for
 * features, less than a second copy of the WebAssembly of the PNG export (0.95 MB packed) needs. It is raised only for something that is meant to be in the file, with the reason and the new
 * size in the pull request, never only to make a check pass.
 */
const SIZE_BUDGET = 4_300_000;

const root = fileURLToPath(new URL('..', import.meta.url));
const repository = resolve(root, '../..');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'no-build': { type: 'boolean' }, out: { type: 'string' } },
});
const { version: ownVersion } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = positionals[0] ?? ownVersion;
if (positionals.length > 1 || !/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(version)) {
  console.error(`The version must be major.minor.patch, not "${positionals.join(' ')}".`);
  process.exit(2);
}

if (!values['no-build']) {
  execFileSync('pnpm', ['run', 'build'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

await writeIcon(join(root, 'icon.png'));
writeFileSync(
  join(root, 'LICENSE'),
  [
    'Licensed under either of the MIT license or the Apache License, Version 2.0, at your option.\n',
    readFileSync(join(repository, 'LICENSE-MIT'), 'utf8'),
    readFileSync(join(repository, 'LICENSE-APACHE'), 'utf8'),
  ].join('\n'),
);

// A changelog of an earlier run must not get into the package when git-cliff fails.
const changelog = join(root, 'CHANGELOG.md');
rmSync(changelog, { force: true });
const inExtension = [
  'apps/vscode',
  'packages/editor',
  'packages/editor-protocol',
  'packages/markdown',
];
const drawnWith = [
  'packages/code',
  'packages/format',
  'packages/drawing',
  'packages/uml',
  'packages/er',
  'packages/c4',
  'packages/mindmap',
  'packages/flowchart',
  'packages/dfd',
];
execFileSync(
  process.execPath,
  [
    fileURLToPath(import.meta.resolve('git-cliff/cli')),
    '--config',
    'cliff.toml',
    ...[...inExtension, ...drawnWith].flatMap((path) => ['--include-path', `${path}/**`]),
    '--tag',
    `v${version}`,
    '--output',
    changelog,
  ],
  { cwd: repository, stdio: 'inherit' },
);

const out = resolve(values.out ?? join(root, 'vsix'));
mkdirSync(out, { recursive: true });
const packagePath = join(out, `cartouche-vscode-${version}.vsix`);
await createVSIX({
  cwd: root,
  packagePath,
  version,
  preRelease: version.startsWith('0.'),
  // Everything the extension needs is bundled into `dist`: no node_modules.
  dependencies: false,
  updatePackageJson: false,
  gitTagVersion: false,
});
const { size } = statSync(packagePath);
if (size > SIZE_BUDGET) {
  // A file that is too large must not be taken for the result.
  rmSync(packagePath);
  console.error(
    `The .vsix has ${size} bytes, more than its budget of ${SIZE_BUDGET} (scripts/package.mjs).`,
  );
  process.exit(1);
}
console.log(packagePath);
