// The files with which an installed desktop app updates itself (docs/releasing.md, "Update files"): one for each target
// that scripts/release-parts.mjs builds, its signature beside it as `<file>.sig`, and `latest.json`, which names them.
//
//   node scripts/update-files.mjs collect <version> <target> <bundle folder> <out>   what `tauri bundle` made for a target
//   node scripts/update-files.mjs latest <version> <folder>                          writes <folder>/latest.json
//
// Both verify each signature as the updater of the app does, against the public key of tauri.conf.json, and end with 1
// when a file or a signature is missing or does not fit. Only a run of release.yml that publishes calls them.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { everything } from './release-parts.mjs';

const releases = 'https://github.com/GravionLabs/cartouche/releases/download';
const config = fileURLToPath(new URL('../apps/desktop/src-tauri/tauri.conf.json', import.meta.url));

/**
 * For each target the name under which the updater looks for it, the end of the file name, and where `tauri bundle` puts
 * the file. The updater asks for `<system>-<arch>-<kind of package>` first and then for `<system>-<arch>`. For Linux only
 * the first is there: an app from the `.deb` finds nothing, and is not given the AppImage.
 */
const updates = {
  'aarch64-apple-darwin': {
    platform: 'darwin-aarch64',
    end: 'aarch64.app.tar.gz',
    // The same name for both architectures and every version.
    made: () => 'macos/Cartouche.app.tar.gz',
  },
  'x86_64-apple-darwin': {
    platform: 'darwin-x86_64',
    end: 'x64.app.tar.gz',
    made: () => 'macos/Cartouche.app.tar.gz',
  },
  'x86_64-pc-windows-msvc': {
    platform: 'windows-x86_64',
    end: 'x64-setup.exe',
    made: (name) => `nsis/${name}`,
  },
  'x86_64-unknown-linux-gnu': {
    platform: 'linux-x86_64-appimage',
    end: 'amd64.AppImage',
    made: (name) => `appimage/${name}`,
  },
};

/** The update file of a target; an error for a target that has none. */
function updateOf(target, version) {
  const update = updates[target];
  if (!update) throw new Error(`no update file is known for the target ${target}`);
  const name = `Cartouche_${version}_${update.end}`;
  return { platform: update.platform, name, made: update.made(name) };
}

const decode = (text) => Buffer.from(text, 'base64').toString('utf8');

/** Whether `signature` is the one of `data` by the Ed25519 key of these 32 bytes. */
function signedBy(key, data, signature) {
  const der = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key]);
  return verify(null, data, createPublicKey({ key: der, format: 'der', type: 'spki' }), signature);
}

/**
 * Why an app of the public key would refuse `data` with this signature as the given version, or undefined. Both are texts
 * of minisign in Base64, as Tauri writes them.
 */
export function signatureProblem(data, signature, publicKey, version) {
  const key = Buffer.from(decode(publicKey).split(/\r?\n/)[1] ?? '', 'base64');
  if (key.length !== 42) return 'cannot be checked: plugins.updater.pubkey is no public key';

  const [, first = '', comment = '', second = ''] = decode(signature).split(/\r?\n/);
  const signed = Buffer.from(first, 'base64');
  const overall = Buffer.from(second, 'base64');
  const prefix = 'trusted comment: ';
  // "ED": the signature is one of the BLAKE2b hash of the file, the only kind that Tauri makes.
  const known = signed.length === 74 && signed.toString('latin1', 0, 2) === 'ED';
  if (!known || overall.length !== 64 || !comment.startsWith(prefix)) {
    return 'has a signature that cannot be read';
  }
  if (!signed.subarray(2, 10).equals(key.subarray(2, 10))) {
    return 'is signed with another key than the one of plugins.updater.pubkey';
  }
  const [bytes, trusted] = [signed.subarray(10), comment.slice(prefix.length)];
  const hash = createHash('blake2b512').update(data).digest();
  if (
    !signedBy(key.subarray(10), hash, bytes) ||
    !signedBy(key.subarray(10), Buffer.concat([bytes, Buffer.from(trusted)]), overall)
  ) {
    return 'does not fit its signature';
  }
  const field = trusted.split('\t').find((part) => part.startsWith('version:'));
  const signedVersion = field?.slice('version:'.length) ?? version;
  return signedVersion === version
    ? undefined
    : `is signed as version ${signedVersion}, not ${version}`;
}

/** What is wrong with the update file `name` and its signature in `files`, or undefined. */
function problemOf(name, files, publicKey, version) {
  const [data, signature] = [files[name], files[`${name}.sig`]];
  if (!data) return `${name} is missing`;
  if (!signature) return `${name}.sig is missing`;
  const problem = signatureProblem(data, signature.toString(), publicKey, version);
  return problem && `${name} ${problem}`;
}

/** The names of all update files of a version, without their signatures. */
const namesOf = (version) => everything.desktop.map(({ target }) => updateOf(target, version).name);

/**
 * The text of `latest.json` for the files (name to content) of a release, or the `problems` that keep it from being
 * written, one line each.
 */
export function latestJson({ version, files, publicKey }) {
  const problems = namesOf(version)
    .map((name) => problemOf(name, files, publicKey, version))
    .filter(Boolean);
  if (problems.length > 0) return { problems };
  const platforms = Object.fromEntries(
    everything.desktop.map(({ target }) => {
      const { platform, name } = updateOf(target, version);
      const signature = files[`${name}.sig`].toString().trim();
      return [platform, { signature, url: `${releases}/v${version}/${name}` }];
    }),
  );
  return { text: `${JSON.stringify({ version, platforms }, null, 2)}\n`, problems };
}

/** The contents of those of the names, and of their signatures, that are in the folder. */
function read(folder, names) {
  const there = names
    .flatMap((name) => [name, `${name}.sig`])
    .filter((name) => existsSync(join(folder, name)));
  return Object.fromEntries(there.map((name) => [name, readFileSync(join(folder, name))]));
}

/** Writes `latest.json` into the folder with the files of the release; returns the problems. */
export function writeLatest(version, folder, publicKey) {
  const files = read(folder, namesOf(version));
  const { text, problems } = latestJson({ version, files, publicKey });
  if (text) writeFileSync(join(folder, 'latest.json'), text);
  return problems;
}

/** Copies the update file of a target and its signature under their names of the release; returns the problems. */
export function collect(version, target, bundles, out, publicKey) {
  const { name, made } = updateOf(target, version);
  for (const end of ['', '.sig']) {
    const from = join(bundles, `${made}${end}`);
    if (!existsSync(from)) return [`tauri bundle made no ${made}${end}`];
    copyFileSync(from, join(out, `${name}${end}`));
  }
  const problem = problemOf(name, read(out, [name]), publicKey, version);
  return problem ? [problem] : [];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  const run = { collect, latest: writeLatest }[command];
  // The public key is the last parameter of both.
  if (!run || args.length !== run.length - 1 || args.includes('')) {
    console.error('usage: update-files.mjs collect <version> <target> <bundle folder> <out>');
    console.error('       update-files.mjs latest <version> <folder>');
    process.exit(2);
  }
  const { pubkey } = JSON.parse(readFileSync(config, 'utf8')).plugins.updater;
  const problems = run(...args, pubkey);
  for (const problem of problems) console.error(`::error::Update files: ${problem}`);
  process.exitCode = problems.length === 0 ? 0 : 1;
}
