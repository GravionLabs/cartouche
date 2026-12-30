// The check of the built `.deb`, on trees as dpkg-deb unpacks them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { problems } from './check-deb.mjs';

const sandbox = mkdtempSync(join(tmpdir(), 'check-deb-test-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));

const types =
  'application/x-cartouche-uml+yaml;application/x-cartouche-er+yaml;application/x-cartouche-c4+yaml;application/x-cartouche-mindmap+yaml;application/x-cartouche-flowchart+yaml;application/x-cartouche-dfd+yaml;';
const entry = `[Desktop Entry]\nExec=cartouche-desktop %F\nIcon=cartouche-desktop\nMimeType=${types}\n`;
const good = {
  'usr/bin/cartouche-desktop': '',
  'usr/share/icons/hicolor/32x32/apps/cartouche-desktop.png': '',
  'usr/share/applications/Cartouche.desktop': entry,
  'usr/share/mime/packages/cartouche-uml.xml': '',
  'usr/share/mime/packages/cartouche-er.xml': '',
  'usr/share/mime/packages/cartouche-c4.xml': '',
  'usr/share/mime/packages/cartouche-mindmap.xml': '',
  'usr/share/mime/packages/cartouche-flowchart.xml': '',
  'usr/share/mime/packages/cartouche-dfd.xml': '',
};

/** A tree with the files of `good`, changed by `changes`; `undefined` leaves a file out. */
function tree(changes = {}) {
  const root = mkdtempSync(join(sandbox, 'tree-'));
  for (const [path, text] of Object.entries({ ...good, ...changes })) {
    if (text === undefined) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const desktop = 'usr/share/applications/Cartouche.desktop';
const withEntry = (from, to) => problems(tree({ [desktop]: entry.replace(from, to) }));

void test('a package with the six types and its entry is fine', () => {
  assert.deepEqual(problems(tree()), []);
});

void test('a missing type is named', () => {
  assert.deepEqual(problems(tree({ 'usr/share/mime/packages/cartouche-c4.xml': undefined })), [
    'missing: usr/share/mime/packages/cartouche-c4.xml',
  ]);
});

void test('no entry and a second entry are refused', () => {
  assert.deepEqual(problems(tree({ [desktop]: undefined })), [
    'expected one desktop entry, found: none',
  ]);
  assert.deepEqual(problems(tree({ 'usr/share/applications/cartouche.desktop': entry })), [
    `expected one desktop entry, found: ${desktop}, usr/share/applications/cartouche.desktop`,
  ]);
});

void test('an entry for plain YAML, or without the types, is refused', () => {
  const yaml = withEntry('MimeType=', 'MimeType=application/yaml;');
  assert.equal(yaml.length, 1);
  assert.match(yaml[0], /^MimeType of .* not the six types$/);
  assert.match(withEntry(`MimeType=${types}\n`, '')[0], /is "", not the six types$/);
});

void test('an entry that takes no file, or names what is not packed, is refused', () => {
  assert.deepEqual(withEntry(' %F', ''), [`Exec of ${desktop} takes no files`]);
  assert.deepEqual(withEntry('Exec=cartouche-desktop', 'Exec=cartouche'), [
    `Exec of ${desktop} names "cartouche", which is not in usr/bin`,
  ]);
  assert.deepEqual(withEntry('Icon=cartouche-desktop', 'Icon=cartouche'), [
    `no icon of the name "cartouche" for ${desktop}`,
  ]);
});

const hasDpkg = spawnSync('dpkg-deb', ['--version']).status === 0;

void test(
  'the script lists a package and fails for one that lacks a type',
  { skip: !hasDpkg },
  () => {
    const run = (changes) => {
      const control =
        'Package: t\nVersion: 1\nArchitecture: all\nMaintainer: t <t@t>\nDescription: t\n';
      const root = tree({ 'DEBIAN/control': control, ...changes });
      const deb = `${root}.deb`;
      assert.equal(spawnSync('dpkg-deb', ['--root-owner-group', '--build', root, deb]).status, 0);
      const script = fileURLToPath(new URL('check-deb.mjs', import.meta.url));
      return spawnSync(process.execPath, [script, deb], { encoding: 'utf8' });
    };
    const fine = run();
    assert.equal(fine.status, 0, fine.stderr);
    assert.match(fine.stdout, /^usr\/share\/mime\/packages\/cartouche-er\.xml$/m);
    const lacking = run({ 'usr/share/mime/packages/cartouche-er.xml': undefined });
    assert.equal(lacking.status, 1);
    assert.equal(lacking.stderr, 'missing: usr/share/mime/packages/cartouche-er.xml\n');
  },
);
