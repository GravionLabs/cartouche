// The import directions of ADR 0001, the walls around the editor and the ban on concrete kinds of ADR 0003 are only as
// good as the rules that check them: an update of oxlint that drops or changes a rule would pass `oxlint` in silence.
// The files below this directory mirror the workspace. Each line that ends with a marker must be reported by one of the
// rules of that marker, every other line must not.
import { spawnSync } from 'node:child_process';
import { globSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = [
  {
    rules: ['no-restricted-imports', 'no-restricted-globals', 'no-restricted-properties'],
    marker: '// forbidden',
  },
  { rules: ['no-concrete-kind'], marker: '// concrete kind' },
];
const dir = fileURLToPath(new URL('.', import.meta.url));
const oxlint = fileURLToPath(new URL('../node_modules/oxlint/bin/oxlint', import.meta.url));

// The project's own configuration, as a copy next to the probes, so that its paths match them. Left out: the ignore
// patterns, which name the probes, and the type-aware rules, which would need a tsconfig here.
// Comments in the file stand on lines of their own.
const source = readFileSync(new URL('../.oxlintrc.json', import.meta.url), 'utf8');
const config = JSON.parse(source.replace(/^\s*\/\/.*$/gm, ''));
delete config.ignorePatterns;
delete config.options;
// The paths of own plugins are relative to the configuration, which moves one level down.
config.jsPlugins = config.jsPlugins.map((path) => `../${path}`);
const copy = `${dir}.oxlintrc.probe.json`;

const files = globSync('{packages,apps}/**/*.ts', { cwd: dir }).map((f) => f.replaceAll('\\', '/'));
let result;
writeFileSync(copy, JSON.stringify(config));
try {
  result = spawnSync(
    process.execPath,
    [oxlint, '-c', '.oxlintrc.probe.json', '-f', 'json', 'packages', 'apps'],
    { cwd: dir, encoding: 'utf8' },
  );
} finally {
  rmSync(copy, { force: true });
}

let diagnostics;
try {
  ({ diagnostics } = JSON.parse(result.stdout));
} catch {
  console.error(`lint probe: oxlint gave no result\n${result.stdout}\n${result.stderr}`);
  process.exit(1);
}
let failed = false;
const counts = [];
for (const { rules, marker } of RULES) {
  const expected = new Set(
    files.flatMap((file) =>
      readFileSync(`${dir}${file}`, 'utf8')
        .split('\n')
        .flatMap((line, i) => (line.endsWith(marker) ? [`${file}:${i + 1}`] : [])),
    ),
  );
  const reported = new Set(
    diagnostics
      .filter((d) => rules.some((rule) => d.code?.includes(rule)))
      .map((d) => `${d.filename.replaceAll('\\', '/')}:${d.labels[0].span.line}`),
  );
  const missing = [...expected].filter((line) => !reported.has(line));
  const extra = [...reported].filter((line) => !expected.has(line));
  counts.push(`${expected.size} by ${rules.join(', ')}`);
  if (expected.size > 0 && missing.length === 0 && extra.length === 0) continue;
  failed = true;
  console.error(`lint probe: ${rules.join(', ')} does not hold`);
  for (const line of missing) console.error(`  not reported: ${line}`);
  for (const line of extra) console.error(`  reported, but allowed: ${line}`);
}
if (failed) process.exit(1);
console.log(`lint probe: forbidden lines reported (${counts.join('; ')}), the allowed ones pass`);
