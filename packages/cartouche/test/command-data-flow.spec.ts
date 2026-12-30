// Each command with a data flow diagram, without a process.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call } from './command-run';

// The renderer and its fonts are in the built package only; what is written is what these tests ask.
vi.mock('../src/png', () => ({
  renderPng: () => Promise.resolve({ content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) }),
}));

const sample = readFileSync(
  fileURLToPath(new URL('../../../testdata/data-flow-diagram/shop.dfd.yaml', import.meta.url)),
  'utf8',
);

let project: string;
const cartouche = (...args: string[]) => call(args, { cwd: project });
const save = (name: string, content: string) => writeFileSync(join(project, name), content);
const read = (name: string) => readFileSync(join(project, name), 'utf8');

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-data-flow-'));
  save('shop.dfd.yaml', sample);
});

afterAll(() => rmSync(project, { recursive: true, force: true }));

describe('cartouche and a data flow diagram', () => {
  it('checks it and places a finding', async () => {
    expect((await cartouche('lint', 'shop.dfd.yaml')).status).toBe(0);
    save('lost.dfd.yaml', sample.replace('to: billing', 'to: nowhere'));

    const { status, stdout } = await cartouche('lint', 'lost.dfd.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^lost\.dfd\.yaml:\d+:\d+: error [a-z-]+: /m);
  });

  it.each([
    ['svg', 'shop.svg'],
    ['png', 'shop.png'],
    ['mermaid', 'shop.mmd'],
    ['plantuml', 'shop.puml'],
    ['md', 'shop.md'],
    ['json', 'shop.dfd.json'],
  ])('writes %s into a folder as %s', async (to, name) => {
    const out = `out-${to}`;

    expect((await cartouche('export', 'shop.dfd.yaml', '--to', to, '--out-dir', out)).status).toBe(
      0,
    );
    expect(readdirSync(join(project, out))).toEqual([name]);
  });

  it('converts to JSON and back, and lints and exports the JSON', async () => {
    await cartouche('convert', 'shop.dfd.yaml', '--to', 'json', '--out', 'copy.dfd.json');

    expect((await cartouche('lint', 'copy.dfd.json')).status).toBe(0);
    expect((await cartouche('export', 'copy.dfd.json', '--to', 'mermaid')).stdout).toContain(
      'flowchart LR\n',
    );
    await cartouche('convert', 'copy.dfd.json', '--to', 'yaml', '--out', 'copy.dfd.yaml');
    await cartouche('convert', 'copy.dfd.yaml', '--to', 'json', '--out', 'again.dfd.json');
    expect(read('again.dfd.json')).toBe(read('copy.dfd.json'));
  });

  it('says what changed between two of them and draws it', async () => {
    save('renamed.dfd.yaml', sample.replace('name: Charge the card', 'name: Charge'));

    const words = await cartouche('diff', 'shop.dfd.yaml', 'renamed.dfd.yaml');
    expect(words.status).toBe(1);
    expect(words.stdout).toContain('changed process "Charge"');
    const picture = await cartouche('diff', 'shop.dfd.yaml', 'renamed.dfd.yaml', '--to', 'svg');
    expect(picture.status).toBe(1);
    expect(picture.stdout).toContain('class="mark-changed"');
  });

  it('names its endings in the help and in errors', async () => {
    expect((await cartouche('--help')).stdout).toContain('(*.dfd.yaml, *.dfd.json)');
    const { status, stderr } = await cartouche(
      'convert',
      'shop.dfd.yaml',
      '--to',
      'json',
      '--out',
      'wrong.yaml',
    );
    expect(status).toBe(2);
    expect(stderr).toContain('*.flow.json or *.dfd.json.');
  });
});
