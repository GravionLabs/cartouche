// What the built `.deb` installs for the file manager: the six MIME types and one desktop entry that names them.
//
//   node apps/desktop/scripts/check-deb.mjs <file.deb>
//
// Needs dpkg-deb. The release workflow runs it on the package it has built.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// The files of linux/ say what the package declares; linux.test.mjs holds them to the patterns of the kinds.
const linux = new URL('../linux/', import.meta.url);
const declared = readdirSync(linux)
  .filter((name) => name.endsWith('.xml'))
  .map((name) => ({
    name,
    type: /<mime-type type="([^"]+)"/.exec(readFileSync(new URL(name, linux), 'utf8'))[1],
  }));
const packages = 'usr/share/mime/packages/';
const applications = 'usr/share/applications/';

/** The files below `root`, with `/` between the folders. */
export function filesOf(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

/** What is wrong with the unpacked package in `root`, one line each. */
export function problems(root) {
  const files = filesOf(root);
  const found = declared
    .map(({ name }) => `${packages}${name}`)
    .sort()
    .filter((path) => !files.includes(path))
    .map((path) => `missing: ${path}`);

  const entries = files.filter((path) => path.startsWith(applications));
  if (entries.length !== 1) {
    return [...found, `expected one desktop entry, found: ${entries.join(', ') || 'none'}`];
  }
  const entry = readFileSync(join(root, entries[0]), 'utf8');
  const value = (key) => new RegExp(`^${key}=(.*)$`, 'm').exec(entry)?.[1] ?? '';

  // Exactly these: one more, such as application/yaml, would offer Cartouche for other files.
  const types = value('MimeType')
    .split(';')
    .filter(Boolean)
    .toSorted((a, b) => a.localeCompare(b));
  const expected = declared.map(({ type }) => type).toSorted((a, b) => a.localeCompare(b));
  if (types.join() !== expected.join()) {
    found.push(`MimeType of ${entries[0]} is "${types.join(';')}", not the six types`);
  }
  const [program, argument] = value('Exec').split(' ');
  if (!/^%[FU]$/.test(argument ?? '')) found.push(`Exec of ${entries[0]} takes no files`);
  if (!existsSync(join(root, 'usr/bin', program))) {
    found.push(`Exec of ${entries[0]} names "${program}", which is not in usr/bin`);
  }
  const icon = `/apps/${value('Icon')}.png`;
  if (!files.some((path) => path.startsWith('usr/share/icons/') && path.endsWith(icon))) {
    found.push(`no icon of the name "${value('Icon')}" for ${entries[0]}`);
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = mkdtempSync(join(tmpdir(), 'check-deb-'));
  try {
    execFileSync('dpkg-deb', ['--extract', process.argv[2], root], { stdio: 'inherit' });
    console.log(filesOf(root).join('\n'));
    const found = problems(root);
    for (const problem of found) console.error(problem);
    process.exitCode = found.length === 0 ? 0 : 1;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
