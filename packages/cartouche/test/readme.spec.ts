// The example of the README, run as a user runs it: against the packed package, outside the workspace.

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installPacked, packageDir } from './pack';
import { programSection } from './readme';

const readme = readFileSync(join(packageDir, 'README.md'), 'utf8');
const example = /^```js\n([\s\S]*?)^```$/m.exec(programSection(readme))![1]!;

describe('the example of the README', () => {
  let project: string;

  beforeAll(() => {
    project = mkdtempSync(join(tmpdir(), 'cartouche-readme-'));
    installPacked(project);
    writeFileSync(join(project, 'example.mjs'), example);
  });

  afterAll(() => rmSync(project, { recursive: true, force: true }));

  const run = () =>
    execFileSync(process.execPath, ['example.mjs'], { cwd: project, encoding: 'utf8' });

  it('writes the SVG of a diagram without errors', () => {
    copyFileSync(
      join(packageDir, '../../samples/shop-domain.uml.yaml'),
      join(project, 'shop.uml.yaml'),
    );
    run();
    expect(readFileSync(join(project, 'shop.svg'), 'utf8')).toMatch(/^<svg /);
  });

  it('prints the findings and writes no SVG for a file that is no diagram', () => {
    rmSync(join(project, 'shop.svg'), { force: true });
    writeFileSync(join(project, 'shop.uml.yaml'), 'kind: nothing\n');
    expect(run).toThrow(
      expect.objectContaining({
        status: 1,
        stdout: expect.stringMatching(
          /^shop\.uml\.yaml:1:7: error format: Unknown kind "nothing"\./,
        ),
      }),
    );
    expect(existsSync(join(project, 'shop.svg'))).toBe(false);
  });
});
