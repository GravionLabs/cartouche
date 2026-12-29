// Makes the folder `testdata/v<version>/` of a release from its tag (docs/releasing.md, "Keep the files of the release").
//
//   node scripts/release-testdata.mjs v0.5.0
//
// `files/` are the samples at the tag, `expected/` starts as a copy of them, and `README.md` is written beside them.
// Where reading and writing a file changes its text, the spec says so: then correct `expected/` and the README by hand.
// It refuses a tag that does not exist and a folder that exists: a folder of a release is never changed. git is its
// only input.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * Writes `<testdata>/<tag>/` from the samples at `tag` of the repository `repo`. Throws, and writes nothing, when the
 * tag is not a release tag or does not exist, or when the folder exists already.
 */
export function makeReleaseFolder(tag, { repo = root, testdata = join(root, 'testdata') } = {}) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`not a release tag: ${tag}`);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  try {
    git('rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`);
  } catch {
    throw new Error(`no tag ${tag} in ${repo}`);
  }

  const folder = join(testdata, tag);
  if (existsSync(folder)) throw new Error(`${folder} exists; a release folder is never changed`);

  const files = git('ls-tree', '--name-only', tag, 'samples/')
    .split('\n')
    .filter((path) => path.endsWith('.yaml'));
  if (files.length === 0) throw new Error(`no .yaml samples at ${tag}`);

  mkdirSync(join(folder, 'files'), { recursive: true });
  mkdirSync(join(folder, 'expected'), { recursive: true });
  for (const path of files) {
    const name = path.slice('samples/'.length);
    const text = git('show', `${tag}:${path}`);
    writeFileSync(join(folder, 'files', name), text);
    writeFileSync(join(folder, 'expected', name), text);
  }
  writeFileSync(join(folder, 'README.md'), readme(tag.slice(1), tag));
  return folder;
}

const readme = (version, tag) => `# Diagram files of release ${version}

**Never edit a file of this folder.** It shows what a user of ${version} holds, and [version 1 only grows](../../docs/adr/0014-changes-of-version-1-until-1-0.md): when [the spec](../../packages/cartouche/test/releases.spec.ts) fails, the code is wrong, not the file.

- \`files/\` – the samples as they were at the tag \`${tag}\`.
- \`expected/\` – the text that a file is written back as after reading it. It is the same as \`files/\`: no file changes when it is read and written.
`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = process.argv[2];
  if (!tag) {
    console.error('usage: node scripts/release-testdata.mjs v<version>');
    process.exit(2);
  }
  try {
    console.log(makeReleaseFolder(tag));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
