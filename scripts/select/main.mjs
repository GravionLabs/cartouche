// node main.mjs --rules <file> --base <revision> [--local], in the folder of the repository. Prints the plan of
// select.mjs to stdout and what it means to stderr.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { plan, report, select, workspace } from './select.mjs';

const { values } = parseArgs({
  options: { rules: { type: 'string' }, base: { type: 'string' }, local: { type: 'boolean' } },
});

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const paths = (text) => text.split('\0').filter(Boolean);

/** The files that differ from where the branch left `base`, also those not committed; null without such a base. */
function changedSince(base) {
  if (!base) return null;
  try {
    const fork = git('merge-base', base, 'HEAD').trim();
    return [
      ...paths(git('diff', '--name-only', '--no-renames', '-z', fork, '--')),
      ...paths(git('ls-files', '--others', '--exclude-standard', '-z')),
    ];
  } catch {
    return null;
  }
}

const root = git('rev-parse', '--show-toplevel').trim();
process.chdir(root);
const packages = workspace(root);
const files = changedSince(values.base);
const selection = files
  ? select(files, packages, JSON.parse(readFileSync(values.rules, 'utf8')), { local: values.local })
  : { all: `there is no base to compare with (${values.base || 'none given'})` };
if (files) process.stderr.write(`difference to ${values.base}: ${files.length} files\n`);
process.stderr.write(report(selection, packages, { local: values.local }));
process.stdout.write(plan(selection, packages));
