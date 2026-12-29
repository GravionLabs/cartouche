// Each command with a flowchart, without a process.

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
  fileURLToPath(new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url)),
  'utf8',
);

let project: string;
const cartouche = (...args: string[]) => call(args, { cwd: project });
const save = (name: string, content: string) => writeFileSync(join(project, name), content);
const read = (name: string) => readFileSync(join(project, name), 'utf8');

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-flowchart-'));
  save('order.flow.yaml', sample);
});

afterAll(() => rmSync(project, { recursive: true, force: true }));

describe('cartouche and a flowchart', () => {
  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'order.flow.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('lost.flow.yaml', sample.replace('to: check', 'to: nowhere'));

    const { status, stdout } = await cartouche('lint', 'lost.flow.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^lost\.flow\.yaml:\d+:\d+: error unknown-node: /);
  });

  it.each([
    ['svg', 'order.svg'],
    ['png', 'order.png'],
    ['mermaid', 'order.mmd'],
    ['plantuml', 'order.puml'],
    ['md', 'order.md'],
    ['json', 'order.flow.json'],
  ])('writes %s into a folder as %s', async (to, name) => {
    const out = `flows-${to}`;

    expect(
      (await cartouche('export', 'order.flow.yaml', '--to', to, '--out-dir', out)).status,
    ).toBe(0);
    expect(readdirSync(join(project, out))).toEqual([name]);
  });

  it('converts to JSON and back, and lints and exports the JSON', async () => {
    await cartouche('convert', 'order.flow.yaml', '--to', 'json', '--out', 'copy.flow.json');

    expect((await cartouche('lint', 'copy.flow.json')).status).toBe(0);
    expect((await cartouche('export', 'copy.flow.json', '--to', 'mermaid')).stdout).toContain(
      'flowchart TB\n',
    );
    await cartouche('convert', 'copy.flow.json', '--to', 'yaml', '--out', 'copy.flow.yaml');
    await cartouche('convert', 'copy.flow.yaml', '--to', 'json', '--out', 'again.flow.json');
    expect(read('again.flow.json')).toBe(read('copy.flow.json'));
  });

  it('names its endings in the help', async () => {
    expect((await cartouche('--help')).stdout).toContain('(*.flow.yaml, *.flow.json)');
  });

  it('says what changed between two of them and draws it', async () => {
    save('renamed.flow.yaml', sample.replace('text: Read the order', 'text: Read it'));

    expect(await cartouche('diff', 'order.flow.yaml', 'renamed.flow.yaml')).toEqual({
      status: 1,
      stdout: 'changed node "Read it": text "Read the order" → "Read it"\n',
      stderr: '',
    });
    const { status, stdout } = await cartouche(
      'diff',
      'order.flow.yaml',
      'renamed.flow.yaml',
      '--to',
      'svg',
    );
    expect(status).toBe(1);
    expect(stdout).toContain('class="mark-changed"');
  });
});
