// The commands of the app, their permissions and the list in docs/desktop.md are one list: a command
// without its permission fails only when it is called, and a permission nobody documents is one too many.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const handled = [...read('../src-tauri/src/main.rs').matchAll(/commands::(\w+),/g)].map(
  (m) => m[1],
);
const built = [...read('../src-tauri/build.rs').matchAll(/^ {4}"(\w+)",$/gm)].map((m) => m[1]);
const granted = JSON.parse(read('../src-tauri/capabilities/main.json')).permissions;
const documented = [...read('../../../docs/desktop.md').matchAll(/^\| `(allow-[\w-]+)` \|/gm)].map(
  (m) => m[1],
);
const permissions = handled.map((command) => `allow-${command.replaceAll('_', '-')}`);

void test('every command of the app is declared, permitted and documented', () => {
  assert.ok(handled.length > 0);
  assert.deepEqual(built, handled);
  assert.deepEqual(granted, permissions);
  assert.deepEqual(documented, permissions);
});

void test('the content security policy is on and names no server', () => {
  const { csp } = JSON.parse(read('../src-tauri/tauri.conf.json')).app.security;
  assert.match(csp, /^default-src 'self';/);
  assert.match(csp, /script-src 'self';/);
  // `ipc.localhost` is how Windows reaches the commands.
  assert.doesNotMatch(csp.replace('http://ipc.localhost', ''), /https?:|wss?:|\*/);
});
