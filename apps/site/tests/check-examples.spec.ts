import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-examples.mjs', import.meta.url));
const dist = fileURLToPath(new URL('../../../packages/cartouche/dist', import.meta.url));
const run = (root: string) =>
  spawnSync(process.execPath, [script, root], { encoding: 'utf8', timeout: 60_000 });

describe('the command that checks the examples', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'check-examples-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('fails with the file and the line of a diagram without a kind', () => {
    mkdirSync(join(root, 'docs/guide'), { recursive: true });
    writeFileSync(join(root, 'docs/guide/x.md'), 'Text\n\n```uml\nversion: 1\nname: x\n```\n');
    mkdirSync(join(root, 'packages/cartouche'), { recursive: true });
    symlinkSync(dist, join(root, 'packages/cartouche/dist'), 'junction');
    const { status, stderr } = run(root);
    expect(status).toBe(1);
    expect(stderr).toMatch(/docs\/guide\/x\.md:4:\d+: error /);
  });

  it('says how to build the command line when it is missing', () => {
    const { status, stderr } = run(root);
    expect(status).toBe(1);
    expect(stderr).toContain('pnpm --filter @gravionlabs/cartouche build');
  });
});
