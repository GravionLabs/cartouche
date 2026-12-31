// Which parts of a release a run of .github/workflows/release.yml builds (docs/releasing.md, "When what is built").
//
//   node scripts/release-parts.mjs
//
// A release and a run by hand build everything; INSTALLERS_ONLY=true leaves the installers of the desktop app. With
// EVENT=pull_request the files that changed since the first parent of HEAD decide: the checkout of a pull request is
// its merge commit. Prints `desktop` (the rows of the matrix), `vsix`, `cli` and `image` for $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const macArm = { os: 'macos-latest', target: 'aarch64-apple-darwin', bundles: 'dmg' };
const macIntel = { os: 'macos-latest', target: 'x86_64-apple-darwin', bundles: 'dmg' };
const windows = { os: 'windows-latest', target: 'x86_64-pc-windows-msvc', bundles: 'nsis' };
const linux = { os: 'ubuntu-24.04', target: 'x86_64-unknown-linux-gnu', bundles: 'deb,appimage' };
const desktop = [macArm, macIntel, windows, linux];

export const everything = { desktop, vsix: true, cli: true, image: true };
export const installers = { desktop, vsix: false, cli: false, image: false };

export const workflow = '.github/workflows/release.yml';
/** The jobs of the workflow that build a part. */
const jobs = {
  desktop: { desktop },
  vsix: { vsix: true },
  cli: { cli: true },
  'image-test': { image: true },
};

/**
 * The files that say how something is packed, with what each one concerns. `paths` of the workflow names the same ones.
 * The source is not here: ci.yml and desktop.yml check it.
 */
export const files = {
  'rust-toolchain.toml': { desktop },
  'apps/desktop/package.json': { desktop },
  'apps/desktop/src-tauri/tauri.conf.json': { desktop },
  'apps/desktop/src-tauri/tauri.macos.conf.json': { desktop: [macArm, macIntel] },
  'apps/desktop/src-tauri/tauri.windows.conf.json': { desktop: [windows] },
  'apps/desktop/src-tauri/tauri.linux.conf.json': { desktop: [linux] },
  'apps/desktop/src-tauri/tauri.updates.conf.json': { desktop },
  'apps/desktop/src-tauri/icons/**': { desktop },
  'apps/desktop/linux/**': { desktop: [linux] },
  'apps/desktop/scripts/check-deb.mjs': { desktop: [linux] },
  'apps/vscode/package.json': { vsix: true },
  'apps/vscode/.vscodeignore': { vsix: true },
  'apps/vscode/build.mjs': { vsix: true },
  'apps/vscode/scripts/**': { vsix: true },
  'packages/cartouche/package.json': { cli: true },
  'packages/cartouche/package.mjs': { cli: true },
  Dockerfile: { image: true },
  '.dockerignore': { image: true },
  'compose.yaml': { image: true },
  'scripts/test-image.sh': { image: true },
};

const matches = (pattern, file) =>
  pattern.endsWith('/**') ? file.startsWith(pattern.slice(0, -2)) : file === pattern;

/** The text of each job, without comments. */
function textOfJobs(yaml) {
  const code = yaml.replace(/^\s*#.*\n/gm, '');
  const texts = code.slice(code.search(/^jobs:$/m)).split(/^(?= {2}[\w-]+:$)/m);
  return Object.fromEntries(
    texts.map((text) => [/^ {2}([\w-]+):$/m.exec(text.split('\n')[0])?.[1] ?? '', text]),
  );
}

/** The parts for the changed files; `before` and `after` are the two versions of the workflow. */
export function partsFor(changed, before, after) {
  const concerned = changed.flatMap((file) =>
    Object.entries(files)
      .filter(([pattern]) => matches(pattern, file))
      .map(([, parts]) => parts),
  );
  if (changed.includes(workflow)) {
    const [old, now] = [textOfJobs(before), textOfJobs(after)];
    for (const [job, parts] of Object.entries(jobs)) {
      if (old[job] !== now[job]) concerned.push(parts);
    }
  }
  return {
    desktop: desktop.filter((row) => concerned.some((parts) => parts.desktop?.includes(row))),
    vsix: concerned.some((parts) => parts.vsix),
    cli: concerned.some((parts) => parts.cli),
    image: concerned.some((parts) => parts.image),
  };
}

function ofPullRequest() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  return partsFor(
    // Without renames a moved file counts under both names.
    git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0'),
    git('show', `HEAD^1:${workflow}`),
    git('show', `HEAD:${workflow}`),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EVENT, INSTALLERS_ONLY } = process.env;
  const parts =
    EVENT === 'pull_request'
      ? ofPullRequest()
      : EVENT === 'workflow_dispatch' && INSTALLERS_ONLY === 'true'
        ? installers
        : everything;
  for (const [part, value] of Object.entries(parts)) {
    console.log(`${part}=${JSON.stringify(value)}`);
  }
}
