// The package that `npm pack` makes, installed into a project outside the workspace.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const packageDir = fileURLToPath(new URL('..', import.meta.url));

/**
 * What an install puts next to the package: its dependencies and theirs, and nothing of the workspace.
 * They are copied from the workspace's install, so that the test needs no registry. Peer dependencies
 * are not: all of this package's are optional.
 */
function installDependencies(from: string, manifest: string, modules: string): void {
  const { dependencies = {} } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    dependencies?: Record<string, string>;
  };
  for (const name of Object.keys(dependencies)) {
    const source = realpathSync(join(from, name));
    cpSync(source, join(modules, name), { recursive: true });
    // In pnpm's store the dependencies of a package lie beside it.
    installDependencies(
      name.startsWith('@') ? dirname(dirname(source)) : dirname(source),
      join(source, 'package.json'),
      modules,
    );
  }
}

/** Installs the packed package into `project` and returns where it is. */
export function installPacked(project: string): string {
  const packed = execFileSync('npm', ['pack', '--json', '--pack-destination', project], {
    cwd: packageDir,
    encoding: 'utf8',
  });
  const [{ filename }] = Object.values(JSON.parse(packed)) as [{ filename: string }];
  const modules = join(project, 'node_modules');
  const installed = join(modules, '@gravionlabs', 'cartouche');
  mkdirSync(installed, { recursive: true });
  execFileSync('tar', ['-xzf', join(project, filename), '-C', installed, '--strip-components=1']);
  installDependencies(join(packageDir, 'node_modules'), join(installed, 'package.json'), modules);
  return installed;
}
