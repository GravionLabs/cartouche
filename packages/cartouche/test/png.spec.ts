// `cartouche export` of many diagrams at a high scale into one folder, run as the built command:
// the pictures of one run must not add up in the renderer until it traps.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const samples = fileURLToPath(new URL('../../../samples/', import.meta.url));

let out: string;

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'cartouche-png-'));
});

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

describe('cartouche export --to png --scale', () => {
  it('writes every picture of a folder at scale 8 in one run', () => {
    const files = readdirSync(samples)
      .filter((name) => name.endsWith('.uml.yaml'))
      .map((name) => join(samples, name));

    const { status, stderr } = spawnSync(
      process.execPath,
      [
        join(packageDir, 'dist', 'cli.js'),
        'export',
        ...files,
        '--to',
        'png',
        '--scale',
        '8',
        '--out-dir',
        out,
      ],
      { encoding: 'utf8' },
    );

    expect(stderr).toBe('');
    expect(status).toBe(0);
    for (const name of files.map((file) =>
      file.replace(/^.*\//, '').replace(/\.uml\.yaml$/, '.png'),
    )) {
      expect(existsSync(join(out, name))).toBe(true);
    }
  }, 300_000);
});
