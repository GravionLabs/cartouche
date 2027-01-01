// Keeps what every session of a coding agent reads small: fails when the root AGENTS.md has more than 8,000 characters,
// a nested one more than 2,000, or when a folder docs/agents-md-refs/ exists. Files of fixtures, templates and skills
// are not instructions of this repository and are left out.
// Usage: node scripts/check-agents-md.mjs [<repository>]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_BUDGET = 8000;
const NESTED_BUDGET = 2000;
const REFS = 'docs/agents-md-refs/';
const NOT_INSTRUCTIONS = /(^|\/)(fixtures|templates|testdata|skills)\//;

const root = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url));
// What git has or would add: nothing of node_modules, of other worktrees or of what is ignored.
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
)
  .split('\0')
  .filter((file) => file !== '' && existsSync(join(root, file)));

const errors = [];
if (!files.includes('AGENTS.md')) errors.push('AGENTS.md is missing.');

const agents = files.filter(
  (file) => (file === 'AGENTS.md' || file.endsWith('/AGENTS.md')) && !NOT_INSTRUCTIONS.test(file),
);
for (const file of agents) {
  const { length } = Array.from(readFileSync(join(root, file), 'utf8'));
  const budget = file === 'AGENTS.md' ? ROOT_BUDGET : NESTED_BUDGET;
  if (length <= budget) continue;
  errors.push(
    `${file} has ${length} characters, at most ${budget} are allowed. Drop what the code or a check already says.`,
  );
}

const reference = files.find((file) => file.startsWith(REFS) || file.includes(`/${REFS}`));
if (reference !== undefined) {
  errors.push(
    `${reference} is a reference file for agents. Delete it: a rule goes into the AGENTS.md of the folder it holds for.`,
  );
}

if (errors.length > 0) {
  console.error(errors.map((error) => `error: ${error}`).join('\n'));
  process.exit(1);
}
