// The update files of a release and latest.json (scripts/update-files.mjs), and what release.yml does for them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collect, latestJson, signatureProblem, writeLatest } from './update-files.mjs';

// Made once with a key that is thrown away: tauri signer sign --app-version 1.2.3 <a file with the text of `data`>.
const data = Buffer.from('an update file\n');
const publicKey =
  'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDA3RjEyQTk4MkNENjZDRTAKUldUZ2JOWXNtQ3J4QnlqVDNsT0F1MXZFamhqNFhwbDRzdS9ndmtmQmt4c0lVaTRxaFo0alpGNjAK';
const signature =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUZ2JOWXNtQ3J4QjFjN0thRzhXRUEySHFzOFhSZXE5ODZoajBSOXVUNEVlTEI1dHVhWXpIVFJhdzJPa21oc0ZUVkJFZ2hibGxhcXRlenRINDdIbWFON3hoczB2KzRYR1FBPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4Njk2NjM5CWZpbGU6c2FtcGxlLmJpbgl2ZXJzaW9uOjEuMi4zClFudVRadkJoREp5V0puejYxVXlLSzMyZXlEYk1vcW5yTzBkT3NGRmlBWVpzbnBUa3BWY2F0K2pQV3grSXpldk0zc1g4eEVYYW5hUWIrMWxrM1h6S0NnPT0K';

const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const { updater } = readJson('apps/desktop/src-tauri/tauri.conf.json').plugins;

const names = [
  'Cartouche_1.2.3_aarch64.app.tar.gz',
  'Cartouche_1.2.3_x64.app.tar.gz',
  'Cartouche_1.2.3_x64-setup.exe',
  'Cartouche_1.2.3_amd64.AppImage',
];
const all = () =>
  Object.fromEntries(
    names.flatMap((name) => [
      [name, data],
      [`${name}.sig`, Buffer.from(`${signature}\n`)],
    ]),
  );
const latest = (files, key = publicKey) => latestJson({ version: '1.2.3', files, publicKey: key });
/** The signature with a change of its decoded text. */
const altered = (from, to) => {
  const text = Buffer.from(signature, 'base64').toString();
  assert.ok(text.includes(from), from);
  return Buffer.from(text.replace(from, to)).toString('base64');
};

void test('latest.json names the file of this release and its signature for every target', () => {
  const { text, problems } = latest(all());
  assert.deepEqual(problems, []);
  const url = (name) =>
    `https://github.com/GravionLabs/cartouche/releases/download/v1.2.3/Cartouche_1.2.3_${name}`;
  // No `linux-x86_64`: an app from the .deb would take it, and get the AppImage.
  assert.deepEqual(JSON.parse(text), {
    version: '1.2.3',
    platforms: {
      'darwin-aarch64': { signature, url: url('aarch64.app.tar.gz') },
      'darwin-x86_64': { signature, url: url('x64.app.tar.gz') },
      'windows-x86_64': { signature, url: url('x64-setup.exe') },
      'linux-x86_64-appimage': { signature, url: url('amd64.AppImage') },
    },
  });
});

void test('a missing target or signature is named, and there is no latest.json', () => {
  for (const missing of Object.keys(all())) {
    const files = all();
    delete files[missing];
    assert.deepEqual(latest(files), { problems: [`${missing} is missing`] });
  }
  assert.equal(latest({}).problems.length, 4);
});

void test('a signature that does not fit the public key is refused', () => {
  const { text, problems } = latest(all(), updater.pubkey);
  assert.equal(text, undefined);
  assert.deepEqual(
    problems,
    names.map(
      (name) => `${name} is signed with another key than the one of plugins.updater.pubkey`,
    ),
  );
});

void test('what the updater would refuse is a problem', () => {
  const problem = (...changed) => {
    const [file = data, text = signature, key = publicKey, version = '1.2.3'] = changed;
    return signatureProblem(file, text, key, version);
  };
  assert.equal(problem(), undefined);
  assert.equal(problem(Buffer.from('another file\n')), 'does not fit its signature');
  // The comment names the version, so it is signed too.
  assert.equal(
    problem(data, altered('version:1.2.3', 'version:1.2.4'), publicKey, '1.2.4'),
    'does not fit its signature',
  );
  assert.equal(
    problem(data, signature, publicKey, '1.2.4'),
    'is signed as version 1.2.3, not 1.2.4',
  );
  for (const text of ['', 'no signature', altered('trusted comment: timestamp', 'timestamp')]) {
    assert.equal(problem(data, text), 'has a signature that cannot be read', text);
  }
  assert.match(problem(data, signature, ''), /pubkey is no public key$/);
});

const work = mkdtempSync(join(tmpdir(), 'update-files-'));
after(() => rmSync(work, { recursive: true, force: true }));
const folder = (files) => {
  const path = mkdtempSync(join(work, 'files-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(path, name)), { recursive: true });
    writeFileSync(join(path, name), content);
  }
  return path;
};

void test('the two macOS builds get different names, the others keep theirs', () => {
  const out = folder({});
  for (const [target, made] of [
    ['aarch64-apple-darwin', 'macos/Cartouche.app.tar.gz'],
    ['x86_64-apple-darwin', 'macos/Cartouche.app.tar.gz'],
    ['x86_64-pc-windows-msvc', 'nsis/Cartouche_1.2.3_x64-setup.exe'],
    ['x86_64-unknown-linux-gnu', 'appimage/Cartouche_1.2.3_amd64.AppImage'],
  ]) {
    const bundles = folder({ [made]: data, [`${made}.sig`]: signature });
    assert.deepEqual(collect('1.2.3', target, bundles, out, publicKey), [], target);
  }
  assert.deepEqual(readdirSync(out).toSorted(), Object.keys(all()).toSorted());
  // What the four jobs collect is what the job `release` takes.
  assert.deepEqual(writeLatest('1.2.3', out, publicKey), []);
  assert.equal(readFileSync(join(out, 'latest.json'), 'utf8'), latest(all()).text);
});

void test('collecting ends without a file, without its signature and with a wrong key', () => {
  const made = 'macos/Cartouche.app.tar.gz';
  const problems = (files, key = publicKey) =>
    collect('1.2.3', 'aarch64-apple-darwin', folder(files), folder({}), key);
  assert.deepEqual(problems({}), [`tauri bundle made no ${made}`]);
  assert.deepEqual(problems({ [made]: data }), [`tauri bundle made no ${made}.sig`]);
  assert.match(
    problems({ [made]: data, [`${made}.sig`]: signature }, updater.pubkey)[0],
    /signed with another key/,
  );
  assert.throws(() => collect('1.2.3', 'riscv64', folder({}), folder({}), publicKey), /riscv64/);
});

void test('the command fails, names each problem and writes no latest.json', () => {
  const script = join(root, 'scripts/update-files.mjs');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const dir = folder(all());
  // Against the key of the app, which has not signed these files.
  const { status, stderr } = run('latest', '1.2.3', dir);
  assert.equal(status, 1);
  assert.equal(stderr.match(/^::error::Update files: .* is signed with another key/gm).length, 4);
  assert.ok(!readdirSync(dir).includes('latest.json'));
  for (const args of [[], ['latest', '1.2.3'], ['latest', '', dir], ['other', '1.2.3', dir]]) {
    assert.equal(run(...args).status, 2, args.join(' '));
  }
});

void test('the app has the public key of the release and the address of the newest one', () => {
  assert.deepEqual(updater.endpoints, [
    'https://github.com/GravionLabs/cartouche/releases/latest/download/latest.json',
  ]);
  // The key of #764.
  assert.equal(
    Buffer.from(updater.pubkey, 'base64').toString(),
    'untrusted comment: minisign public key: 4D1254D074CB7031\n' +
      'RWQxcMt00FQSTTKrixY3A1euXBVVyrgOdoHCGK8pz0IpSblUrxZTJdul\n',
  );
});

const release = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
/** The text of the step of this name. */
const step = (name) => {
  const text = release
    .split(/^(?= {6}- | {2}[\w-]+:$)/m)
    .filter((part) => part.startsWith(`      - name: ${name}\n`));
  assert.equal(text.length, 1, name);
  return text[0];
};
const publishes = "needs.version.outputs.publish == 'true'";

void test('a release without a signing secret fails and names it, before the build', () => {
  const check = step('Check the secrets of the update files');
  assert.ok(check.includes(`        if: ${publishes}\n`));
  assert.ok(release.indexOf(check) < release.indexOf(step('Build the app')));
  const script = check.split('        run: |\n')[1].replace(/^ {10}/gm, '');
  const run = (key, password) =>
    spawnSync('bash', ['-eo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        HAS_TAURI_SIGNING_PRIVATE_KEY: key,
        HAS_TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password,
      },
    });
  assert.equal(run('true', 'true').status, 0);
  const both = run('false', 'false');
  assert.equal(both.status, 1);
  assert.match(
    both.stdout,
    /^::error::.*: TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PASSWORD /,
  );
  const one = run('true', 'false');
  assert.equal(one.status, 1);
  assert.match(one.stdout, /^::error::.*: TAURI_SIGNING_PRIVATE_KEY_PASSWORD /);
});

void test('only a run that publishes makes update files and gets the signing secrets', () => {
  assert.equal(
    readJson('apps/desktop/src-tauri/tauri.conf.json').bundle.createUpdaterArtifacts,
    undefined,
  );
  assert.equal(
    readJson('apps/desktop/src-tauri/tauri.updates.conf.json').bundle.createUpdaterArtifacts,
    true,
  );
  assert.ok(step('Collect the update files').includes(`        if: ${publishes}\n`));

  // Every use of a secret is one of these: whether it is set, or the two steps that bundle.
  const uses = release.match(/^.*secrets\.TAURI_.*$/gm).map((line) => line.trim());
  const secrets = ['TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD'];
  assert.deepEqual(uses, [
    ...secrets.map((name) => `HAS_${name}: \${{ secrets.${name} != '' }}`),
    ...secrets.map((name) => `${name}: \${{ ${publishes} && secrets.${name} || '' }}`),
    ...secrets.map((name) => `${name}: \${{ secrets.${name} }}`),
  ]);
  // The second of them runs in a release only: `sign` is set by a step with this condition.
  assert.ok(step('Decide about the macOS signature').includes(`&& ${publishes}\n`));
  assert.ok(
    step('Make the installers, signed and notarized').includes(
      "        if: steps.sign.outputs.sign == 'true'\n",
    ),
  );
});

void test('latest.json is written before the checksums, and they before the release', () => {
  const order = [
    'Write latest.json',
    'Write the checksums',
    'Publish the release with its files',
  ].map((name) => release.indexOf(step(name)));
  assert.deepEqual(
    order,
    order.toSorted((a, b) => a - b),
  );
});
