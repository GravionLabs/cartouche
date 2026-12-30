import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { YAML_LIMITS } from '@gravionlabs/cartouche-format';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { filesInside } from './files';

let base: string;
let workspace: string;
let page: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'cartouche-files-'));
  workspace = join(base, 'workspace');
  page = join(workspace, 'docs', 'page.md');
  mkdirSync(join(workspace, 'docs'), { recursive: true });
  writeFileSync(join(workspace, 'docs', 'near'), 'near');
  writeFileSync(join(workspace, 'top'), 'top');
  writeFileSync(join(base, 'secret'), 'secret');
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('filesInside', () => {
  const read = (link: string) => filesInside(() => [workspace])(link, page);

  it('reads a link from the folder of the page, and one with / from the allowed folder', () => {
    expect(read('near')).toBe('near');
    expect(read('/top')).toBe('top');
    expect(filesInside(() => [workspace])('docs/near', undefined)).toBe('near');
  });

  it('reads nothing outside the folders, also through a symbolic link', () => {
    symlinkSync(join(base, 'secret'), join(workspace, 'docs', 'way'));

    expect(read('../../secret')).toBeUndefined();
    expect(read(join(base, 'secret'))).toBeUndefined();
    expect(read('way')).toBeUndefined();
  });

  it('reads no file that is missing or too large', () => {
    writeFileSync(join(workspace, 'docs', 'large'), 'a'.repeat(YAML_LIMITS.maxBytes + 1));

    expect(read('missing')).toBeUndefined();
    expect(read('large')).toBeUndefined();
  });

  it('asks for the folders at every link', () => {
    let folders: string[] = [];
    const files = filesInside(() => folders);
    expect(files('near', page)).toBeUndefined();

    folders = [workspace];

    expect(files('near', page)).toBe('near');
  });
});
