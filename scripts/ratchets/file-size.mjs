// File-size ratchet: a tracked TypeScript file in packages/ or apps/ may not be longer than LIMIT lines.
// The files above LIMIT today are in the baseline with their line count; the baseline can only shrink.
// Run without arguments to check, `--update` to lower the entries after a split (it never adds one),
// `--init` once to write the baseline from the current state.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LIMIT = 800;
export const BASELINE = 'scripts/ratchets/file-size-baseline.json';

const SOURCE = /\.(?:[cm]?tsx?)$/;
const EXCLUDE = [
  /^(?:.*\/)?testdata\//, // copies kept as they are
  /^(?:.*\/)?lint-probe\//, // probes of the linter
  /(?:^|\/)node_modules\//,
  /(?:^|\/)dist\//,
  /\.d\.[cm]?ts$/, // declarations
  /\.generated\.[cm]?tsx?$/,
  /(?:^|\/)probe\.[cm]?tsx?$/,
];

// Lines of a text; a final line break ends the last line and does not start one.
export function lineCount(text) {
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

// Whether the file at this path (relative to the root, with '/') is counted.
export function isCounted(path) {
  return (
    (path.startsWith('packages/') || path.startsWith('apps/')) &&
    SOURCE.test(path) &&
    !EXCLUDE.some((re) => re.test(path))
  );
}

// The problems of the files (`{ path, lines }`, the counted ones) against the baseline (`{ path: lines }`).
export function sizeProblems(files, baseline, limit = LIMIT) {
  const problems = [];
  const lines = new Map(files.map((f) => [f.path, f.lines]));
  for (const { path, lines: n } of files) {
    if (n <= limit) continue;
    if (!(path in baseline)) {
      problems.push(`${path}: ${n} lines, above ${limit}; split the file into smaller ones`);
    } else if (n > baseline[path]) {
      problems.push(
        `${path}: grew from ${baseline[path]} to ${n} lines; split the file, the baseline does not grow`,
      );
    } else if (n < baseline[path]) {
      problems.push(
        `${path}: shrank from ${baseline[path]} to ${n} lines; lower its entry with --update`,
      );
    }
  }
  for (const path of Object.keys(baseline).sort()) {
    const n = lines.get(path);
    if (n === undefined || n <= limit) {
      problems.push(`${path}: no longer above ${limit} lines; remove its entry with --update`);
    }
  }
  return problems.sort();
}

// The baseline after --update: the entries of the files still above the limit, lowered to their current
// length when they shrank. An entry never rises, so a file that grew keeps failing the check.
export function pruned(files, baseline, limit = LIMIT) {
  const out = {};
  for (const { path, lines } of files) {
    if (lines > limit && path in baseline) out[path] = Math.min(lines, baseline[path]);
  }
  return sortObject(out);
}

export function sortObject(obj) {
  return Object.fromEntries(
    Object.keys(obj)
      .sort()
      .map((k) => [k, obj[k]]),
  );
}

function trackedFiles() {
  const listed = execFileSync('git', ['ls-files', '-z', '--', 'packages', 'apps'], {
    encoding: 'utf8',
  });
  return listed
    .split('\0')
    .filter(isCounted)
    .map((path) => ({ path, lines: lineCount(readFileSync(path, 'utf8')) }));
}

function main(argv) {
  const files = trackedFiles();
  if (argv.includes('--init') || argv.includes('--update')) {
    const baseline = argv.includes('--init')
      ? sortObject(
          Object.fromEntries(files.filter((f) => f.lines > LIMIT).map((f) => [f.path, f.lines])),
        )
      : pruned(files, JSON.parse(readFileSync(BASELINE, 'utf8')));
    writeFileSync(BASELINE, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`wrote ${BASELINE} with ${Object.keys(baseline).length} entries`);
    return 0;
  }
  const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const problems = sizeProblems(files, baseline);
  for (const p of problems) console.error(`file size: ${p}`);
  if (problems.length) return 1;
  console.log(
    `file size: ${files.length} files checked, ${Object.keys(baseline).length} above ${LIMIT} lines in the baseline`,
  );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
