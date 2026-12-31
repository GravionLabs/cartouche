// The commands of the app, their permissions and the list in docs/desktop.md are one list: a command
// without its permission fails only when it is called, and a permission nobody documents is one too many.
// The web app calls the commands by name, so each name it passes to `invoke` is one of that list too.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** The commands in the `generate_handler!` list; one that is commented out is not in it. */
const registered = (mainRs) => {
  const list = /generate_handler!\[([^\]]*)\]/.exec(mainRs.replaceAll(/\/\/.*/g, ''))?.[1] ?? '';
  return [...list.matchAll(/commands::(\w+)/g)].map((m) => m[1]);
};

/**
 * The first argument of every call of `invoke`: the name of the command, or the call as written when
 * the name is not a plain string, so that no call escapes the comparison.
 */
const invoked = (source) =>
  [...source.matchAll(/\binvoke\s*(?=[<(])/g)].map(({ index }) => {
    const call = source.slice(index);
    const name = /^invoke\s*(?:<[^(]*>\s*)?\(\s*(['"`])([^'"`$\n]+)\1\s*[,)]/.exec(call)?.[2];
    return name ?? call.split('\n', 1)[0];
  });

/** What the sources pass to `invoke` and `main.rs` does not register. */
const unregistered = (sources, mainRs) => {
  const commands = registered(mainRs);
  return sources.flatMap(invoked).filter((name) => !commands.includes(name));
};

const host = new URL('../../web/src/app/host/', import.meta.url);
const hostSources = readdirSync(host, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => readFileSync(`${entry.parentPath}/${entry.name}`, 'utf8'));
const handled = registered(read('../src-tauri/src/main.rs'));
const built = [...read('../src-tauri/build.rs').matchAll(/^ {4}"(\w+)",$/gm)].map((m) => m[1]);
const granted = JSON.parse(read('../src-tauri/capabilities/main.json')).permissions;
const documented = [
  ...read('../../../docs/desktop.md').matchAll(/^\| `((?:helix:)?allow-[\w-]+)` \|/gm),
].map((m) => m[1]);
// The only permissions of a plugin. Its default set would also read and write files.
const updater = ['helix:allow-update-check', 'helix:allow-update-install'];
const permissions = handled.map((command) => `allow-${command.replaceAll('_', '-')}`);

void test('every command of the app is declared, permitted and documented', () => {
  assert.ok(handled.length > 0);
  assert.deepEqual(built, handled);
  assert.deepEqual(granted, [...permissions, ...updater]);
  assert.deepEqual(documented, [...permissions, ...updater]);
});

void test('the crate and the package of the updater are of the same version of Helix', () => {
  const tag = /^tauri-plugin-helix = .*tag = "v([\d.]+)"/m.exec(
    read('../src-tauri/Cargo.toml'),
  )?.[1];
  const web = JSON.parse(read('../../web/package.json'));
  assert.equal(tag, web.dependencies['@gravionlabs/helix-tauri']);
});

void test('every command the web app invokes is registered', () => {
  assert.ok(hostSources.flatMap(invoked).length > 0);
  const unknown = unregistered(hostSources, read('../src-tauri/src/main.rs'));
  assert.deepEqual(unknown, [], `not in generate_handler! of main.rs: ${unknown.join(', ')}`);
});

void test('a name that is not registered is found', () => {
  const mainRs = `
    tauri::generate_handler![
      commands::open_files,
      // commands::read_file,
      commands::save_file
    ]`;
  const sources = [
    `invoke('open_files', { filters }); invoke<Saved | null>("save_file");`,
    `invoke('read_file', { id });\ninvoke<readonly Array<File>>(\n  \`opne_files\`,\n);`,
    'invoke(command);',
    "invoke('open_' + kind);",
  ];
  assert.deepEqual(unregistered(sources, mainRs), [
    'read_file',
    'opne_files',
    'invoke(command);',
    "invoke('open_' + kind);",
  ]);
});
