// The content security policies of the desktop app and of the container, word for word: a change of what the app
// may load has to be made here too. docs/desktop.md and docs/self-hosting.md say why each allows what it does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

void test('the policy of the desktop app', () => {
  const { csp } = JSON.parse(read('../src-tauri/tauri.conf.json')).app.security;
  assert.deepEqual(csp.split('; '), [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    // `ipc.localhost` is how Windows reaches the commands.
    "connect-src 'self' ipc: http://ipc.localhost",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-src 'none'",
  ]);
});

void test('the policy of the container', () => {
  const policies = [
    ...read('../../../Dockerfile').matchAll(
      /add_header Content-Security-Policy "([^"]*)" always;/g,
    ),
  ].map(([, policy]) => policy.split('; '));
  assert.deepEqual(policies, [
    [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ],
  ]);
});
