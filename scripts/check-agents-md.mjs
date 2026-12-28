// Keeps what every session of a coding agent reads small: fails when an AGENTS.md, the root one or a nested one, or a
// file under docs/agents-md-refs/ has more than 8,000 characters, or when its AGENTS.md does not name such a file.
// Usage: node scripts/check-agents-md.mjs [<repository>]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BUDGET = 8000;
const REFS = 'docs/agents-md-refs/';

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
  .filter((file) => file.endsWith('.md') && existsSync(join(root, file)));
const read = (file) => readFileSync(join(root, file), 'utf8');

const errors = [];
if (!files.includes('AGENTS.md')) errors.push('AGENTS.md is missing.');

const agents = files.filter((file) => file === 'AGENTS.md' || file.endsWith('/AGENTS.md'));
const references = files.filter((file) => file.startsWith(REFS) || file.includes(`/${REFS}`));

for (const file of [...agents, ...references]) {
  const { length } = Array.from(read(file));
  if (length <= BUDGET) continue;
  const todo = agents.includes(file)
    ? `Move what only some tasks need to ${REFS}<topic>.md and name it there: "Before <task>, read <file>".`
    : 'Split it by topic, or drop what the code or a check already says.';
  errors.push(`${file} has ${length} characters, at most ${BUDGET} are allowed. ${todo}`);
}

for (const file of references) {
  // The directory the reference file belongs to, '' for the root; its AGENTS.md names it relative to itself.
  const owner = file.slice(0, file.indexOf(REFS));
  const agentsFile = `${owner}AGENTS.md`;
  const name = file.slice(owner.length);
  // Whole paths only: `a/docs/agents-md-refs/x.md` does not name `docs/agents-md-refs/x.md`.
  const named = agents.includes(agentsFile) ? read(agentsFile).match(/[\w./-]+\.md\b/g) : null;
  if (named?.includes(name)) continue;
  errors.push(
    `${agentsFile} does not name ${file}. Add the line "Before <task>, read \`${name}\`." to it, or delete the file.`,
  );
}

if (errors.length > 0) {
  console.error(errors.map((error) => `error: ${error}`).join('\n'));
  process.exit(1);
}
