// The files of `linux/` belong together: every type the desktop entry opens is declared, with the
// pattern of a kind of diagram.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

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

  assert.deepEqual(declared.map(({ pattern }) => pattern).sort(), [
    '*.c4.yaml',
    '*.er.yaml',
    '*.mindmap.yaml',
    '*.uml.yaml',
  ]);
  assert.deepEqual(opened.sort(), declared.map(({ type }) => type).sort());
});
