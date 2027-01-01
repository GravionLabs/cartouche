// What `scripts/verify.sh --changed` runs for a list of changed files. No dependency: CI runs the copy of the base
// commit, outside of the workspace. The rules are scripts/changed-paths.json.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const GROUPS = ['packages', 'apps'];
const DEPENDENCIES = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
/** The only package with Rust. */
const RUST = 'apps/desktop';

/** The packages of the workspace below `root`, by their folder. */
export function workspace(root) {
  const manifests = new Map();
  for (const group of GROUPS) {
    for (const name of readdirSync(join(root, group)).toSorted((a, b) => a.localeCompare(b))) {
      const file = join(root, group, name, 'package.json');
      if (existsSync(file))
        manifests.set(`${group}/${name}`, JSON.parse(readFileSync(file, 'utf8')));
    }
  }
  const names = new Map([...manifests].map(([dir, manifest]) => [manifest.name, dir]));
  return new Map(
    [...manifests].map(([dir, manifest]) => [
      dir,
      {
        name: manifest.name,
        scripts: Object.keys(manifest.scripts ?? {}),
        uses: DEPENDENCIES.flatMap((key) => Object.keys(manifest[key] ?? {}))
          .filter((name) => names.has(name))
          .map((name) => names.get(name)),
      },
    ]),
  );
}

/**
 * The files of the repository in `root` that differ from where the branch left `base`, also those not committed; null
 * without such a base.
 */
export function changedSince(base, root) {
  if (!base) return null;
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const paths = (text) => text.split('\0').filter(Boolean);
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

/** A pattern is a file, a folder that ends with `/`, or a path with `*` within one segment. */
export function matches(pattern, path) {
  if (pattern.endsWith('/')) return path.startsWith(pattern);
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${source}$`).test(path);
}

const hit = (rule, path) => rule.paths.some((pattern) => matches(pattern, path));

/** Throws for rules this selector does not fully understand; the gate then runs everything. */
function check(rules, packages) {
  for (const rule of [...rules.everything, ...rules.rules]) {
    if (!rule.why || !rule.paths?.length) throw new Error('a rule needs paths and a reason');
    for (const key of Object.keys(rule)) {
      if (!['paths', 'why', 'changes', 'tests'].includes(key))
        throw new Error(`unknown key "${key}" in a rule`);
    }
    for (const dir of [...(rule.changes ?? []), ...(rule.tests ?? [])]) {
      if (!packages.has(dir)) throw new Error(`a rule names "${dir}", which is no package`);
    }
  }
}

/**
 * `files` are the changed paths, `packages` is what `workspace` returns. Returns `{ all: why }` or the folders of the
 * packages: `changed` (their code or what they ship), `read` (only their tests read what changed), `reached` (they
 * depend on a changed one) and what each step runs.
 */
export function select(files, packages, rules, { local = false } = {}) {
  check(rules, packages);
  const changed = new Map();
  const read = new Map();
  const note = (map, dir, why) => map.has(dir) || map.set(dir, why);
  for (const file of files) {
    const everything = rules.everything.find((rule) => hit(rule, file));
    if (everything) return { all: `${file} changed: ${everything.why}` };
    const own = file.split('/').slice(0, 2).join('/');
    const owned = file !== own && packages.has(own);
    if (owned) note(changed, own, file);
    const found = rules.rules.filter((rule) => hit(rule, file));
    for (const rule of found) {
      for (const dir of rule.changes ?? []) note(changed, dir, `${file}: ${rule.why}`);
      for (const dir of rule.tests ?? []) note(read, dir, `${file}: ${rule.why}`);
    }
    if (!owned && found.length === 0) return { all: `no rule and no package covers ${file}` };
  }

  const reached = new Map();
  const queue = [...changed.keys()];
  for (const dir of queue) {
    for (const [other, { uses }] of packages) {
      if (changed.has(other) || reached.has(other) || !uses.includes(dir)) continue;
      reached.set(other, `depends on ${dir}`);
      queue.push(other);
    }
  }
  for (const dir of changed.keys()) read.delete(dir);

  const selected = [...packages.keys()].filter(
    (dir) => changed.has(dir) || read.has(dir) || reached.has(dir),
  );
  const tested = local ? selected.filter((dir) => changed.has(dir) || read.has(dir)) : selected;
  const touched = (dir) => files.some((file) => file.startsWith(rules.browser_tests[dir] ?? '\0'));
  const having = (dirs, script) => dirs.filter((dir) => packages.get(dir).scripts.includes(script));
  return {
    changed,
    read,
    reached,
    typecheck: having(selected, 'typecheck'),
    build: selected,
    test: having(tested, 'test'),
    perf: having(tested, 'perf'),
    e2e: having(selected, 'e2e').filter((dir) => !local || touched(dir)),
    rust: tested.includes(RUST),
  };
}

/** The lines that verify.sh reads. It takes anything without `all=0` and `end` as everything. */
export function plan(selection, packages) {
  if (selection.all) return 'all=1\nend\n';
  const lines = ['all=0'];
  for (const step of ['typecheck', 'build', 'test', 'perf', 'e2e']) {
    for (const dir of selection[step]) lines.push(`${step}=${packages.get(dir).name}`);
  }
  lines.push(`rust=${selection.rust ? 1 : 0}`, 'end');
  return `${lines.join('\n')}\n`;
}

/** What runs, what is left out and why, for a person. */
export function report(selection, packages, { local = false } = {}) {
  if (selection.all) return `everything runs: ${selection.all}\n`;
  const { changed, read, reached } = selection;
  const lines = [
    'always runs: install, format (also of Rust), ADR numbers, AGENTS.md size, SVG files, lint',
  ];
  for (const dir of packages.keys()) {
    if (changed.has(dir)) lines.push(`changed: ${dir} (${changed.get(dir)})`);
    else if (read.has(dir)) lines.push(`read by tests: ${dir} (${read.get(dir)})`);
    else if (reached.has(dir)) lines.push(`reached: ${dir} (${reached.get(dir)})`);
    else lines.push(`left out: ${dir} (nothing it has, reads or depends on changed)`);
  }
  const list = (dirs) => (dirs.length ? dirs.join(', ') : 'none');
  lines.push(
    `typecheck: ${list(selection.typecheck)}`,
    `build (with what they depend on): ${list(selection.build)}`,
    `tests: ${list(selection.test)}`,
    `budgets: ${list(selection.perf)}`,
    `browser tests: ${list(selection.e2e)}`,
    `clippy and tests of Rust: ${selection.rust ? 'run' : `left out (${RUST} has nothing to test here)`}`,
  );
  if (local) {
    const skipped = [...reached.keys()].filter((dir) => !read.has(dir));
    lines.push(
      `left to CI (--local): tests and budgets of the reached packages (${list(skipped)}); ` +
        'browser tests, unless they changed themselves',
    );
  }
  return `${lines.join('\n')}\n`;
}
