// The files of `linux/` belong together: every type the desktop entry opens is declared, with the
// pattern of a kind of diagram, and the `.deb` packs all of them.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const linux = new URL('../linux/', import.meta.url);
const read = (name) => readFileSync(new URL(name, linux), 'utf8');

void test('the desktop entry opens the declared types, one for each pattern', () => {
  const declared = readdirSync(linux)
    .filter((name) => name.endsWith('.xml'))
    .map(read)
    .map((xml) => ({
      type: /<mime-type type="([^"]+)"/.exec(xml)[1],
      pattern: /<glob pattern="([^"]+)"/.exec(xml)[1],
    }));
  const opened = /^MimeType=(.*);$/m.exec(read('cartouche.desktop'))[1].split(';');

  // The patterns of the kinds of the app, which a test of the web app holds to its registry.
  const patterns = new URL('../../web/src/app/host/desktop-file-patterns.json', import.meta.url);
  const kinds = JSON.parse(readFileSync(patterns, 'utf8')).filter((p) => p.endsWith('.yaml'));
  assert.deepEqual(declared.map(({ pattern }) => pattern).sort(), kinds.toSorted());
  assert.deepEqual(opened.sort(), declared.map(({ type }) => type).sort());
});

void test('the .deb packs every file of linux/, and none names plain YAML', () => {
  const tauri = new URL('../src-tauri/', import.meta.url);
  const config = JSON.parse(readFileSync(new URL('tauri.linux.conf.json', tauri), 'utf8'));
  const { desktopTemplate, files } = config.bundle.linux.deb;
  const packed = [desktopTemplate, ...Object.values(files)].map((path) =>
    fileURLToPath(new URL(path, tauri)),
  );

  const names = readdirSync(linux);
  const byName = (a, b) => a.localeCompare(b);
  assert.deepEqual(
    packed.toSorted(byName),
    names.map((name) => fileURLToPath(new URL(name, linux))).toSorted(byName),
  );
  for (const [target, source] of Object.entries(files)) {
    assert.equal(target, `/usr/share/mime/packages/${source.split('/').at(-1)}`);
  }
  for (const name of names) {
    // A type of its own only: `application/yaml` as a parent is fine, as a type of the entry it is not.
    assert.doesNotMatch(read(name), /<mime-type type="(application|text)\/(x-)?yaml"/, name);
    assert.doesNotMatch(read(name), /pattern="\*\.ya?ml"/, name);
    assert.doesNotMatch(read(name), /^MimeType=(.*;)?(application|text)\/(x-)?yaml(;|$)/m, name);
  }
});
