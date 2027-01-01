// node scripts/checks.mjs examples|viewer, in the repository: one of the `checks` of .agents/config.json. It does
// nothing when the difference to origin/release/next, uncommitted and new files included, cannot change its answer.
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSitePage } from '../apps/site/src/lib/pages.ts';
import { changedSince, workspace } from './select/select.mjs';

const BASE = 'origin/release/next';

/** The folders of `dir` and of the packages of this repository it depends on, also through another one. */
function withDependencies(dir, packages) {
  const found = new Set([dir]);
  for (const each of found) for (const used of packages.get(each)?.uses ?? []) found.add(used);
  return [...found];
}

const CHECKS = {
  examples: {
    reads: (file) =>
      isSitePage(file) || file.startsWith('docs/examples/') || file.startsWith('samples/'),
    cwd: '.',
    script: 'apps/site/scripts/check-examples.mjs',
    advice:
      'Make each example named above a whole diagram that `cartouche lint` has nothing to say about.',
  },
  viewer: {
    reads: (file, packages) =>
      withDependencies('packages/viewer', packages).some((dir) => file.startsWith(`${dir}/`)),
    // esbuild takes its paths from the folder it is started in.
    cwd: 'packages/viewer',
    script: 'scripts/build.mjs',
    advice:
      'Fix the error above. Over the budget: make the viewer smaller, for example do not let it import what only ' +
      'the editor needs; packages/viewer/scripts/size-budget.mjs holds the budget.',
  },
};

/** The names of the checks that the changed `files` can turn red; `packages` is what `workspace` returns. */
export function checksFor(files, packages) {
  return Object.keys(CHECKS).filter((name) =>
    files.some((file) => CHECKS[name].reads(file, packages)),
  );
}

function main(name) {
  if (!Object.hasOwn(CHECKS, name ?? '')) {
    console.error(`usage: checks.mjs ${Object.keys(CHECKS).join('|')}`);
    return 2;
  }
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const files = changedSince(BASE, root);
  // Without a base to compare with the check runs.
  if (files && !checksFor(files, workspace(root)).includes(name)) {
    console.log(`${name}: left out, nothing it reads differs from ${BASE}`);
    return 0;
  }
  const { cwd, script, advice } = CHECKS[name];
  const { status } = spawnSync(process.execPath, [script], {
    cwd: join(root, cwd),
    stdio: 'inherit',
  });
  if (status === 0) return 0;
  console.error(`${name}: ${advice}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv[2]);
}
