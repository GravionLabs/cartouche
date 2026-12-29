// Names the release tags `v<x.y.z>` that have no folder `testdata/v<x.y.z>/` yet (docs/releasing.md, "Keep the files of
// the release"). It is a hint: it always exits with 0, also without tags, in a shallow clone or when git fails. In GitHub
// Actions each one is a warning annotation.
// Usage: node scripts/release-folders-hint.mjs [<repository>]
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RELEASE = /^v\d+\.\d+\.\d+$/;

const numbers = (tag) => tag.slice(1).split('.').map(Number);
const byVersion = (a, b) => {
  const x = numbers(a);
  const y = numbers(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

/** The release tags among `tags` that have no folder among `folders`, the oldest first. */
export function missingFolders(tags, folders) {
  const have = new Set(folders);
  return tags.filter((tag) => RELEASE.test(tag) && !have.has(tag)).sort(byVersion);
}

/** One line for each missing folder: a warning annotation in GitHub Actions, a hint elsewhere. */
export function hintLines(missing, { github }) {
  return missing.map((tag) => {
    const text =
      `release ${tag} has no folder testdata/${tag}/. After the release, in a pull request into release/next, ` +
      `run: node scripts/release-testdata.mjs ${tag} (docs/releasing.md)`;
    return github ? `::warning::${text}` : `hint: ${text}`;
  });
}

/** The lines for the repository at `root`. Nothing when git fails or there are no tags; it never throws. */
export function run(root, { github }) {
  try {
    const tags = execFileSync('git', ['-C', root, 'tag', '--list', 'v*'], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
    let folders = [];
    try {
      folders = readdirSync(join(root, 'testdata'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      // No testdata/ folder at all: every release is missing its folder.
    }
    return hintLines(missingFolders(tags, folders), { github });
  } catch {
    return [];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url));
  for (const line of run(root, { github: process.env.GITHUB_ACTIONS === 'true' }))
    console.log(line);
  process.exit(0);
}
