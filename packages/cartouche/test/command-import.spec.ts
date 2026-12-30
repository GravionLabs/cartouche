import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { call } from './command-run';

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'cartouche-import-'));
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

function put(path: string, content: string): void {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

const run = (...args: string[]) => call(['import', ...args], { cwd: folder });

/** The names of the classes of a written diagram. */
const classesOf = (yaml: string): string[] =>
  [...yaml.matchAll(/^ {2}- id: (?!namespace:)(\S+)$/gm)].map(([, id]) => id!);

describe('cartouche import', () => {
  it('writes the diagram of a folder to standard output, named after the folder', async () => {
    put('src/Order.cs', 'namespace Shop; public class Order { }\n');
    put('src/deep/er/Line.cs', 'namespace Shop; public class Line { }\n');

    const { status, stdout, stderr } = await run('src/');

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatch(/^kind: class-diagram\nversion: 1\nname: src\n/);
    expect(stdout).toContain('name: Shop');
    expect(classesOf(stdout)).toEqual(['Shop.Line', 'Shop.Order']);
  });

  it('writes to --out under the name of --name, and the file passes lint', async () => {
    put('Order.cs', 'public class Order { }\n');

    const result = await run('Order.cs', '--out', 'domain.uml.yaml', '--name', 'Domain');

    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'domain.uml.yaml'), 'utf8')).toContain('name: Domain\n');
    expect((await call(['lint', 'domain.uml.yaml'], { cwd: folder })).stdout).toBe('');
  });

  it('names a diagram of one file after it, without its ending, also with a byte order mark', async () => {
    put('Order.cs', '﻿public class Order { }\r\n');

    const { stdout, stderr } = await run('Order.cs');

    expect(stderr).toBe('');
    expect(stdout).toContain('name: Order\n');
    expect(classesOf(stdout)).toEqual(['Order']);
  });

  it('takes the name of the current folder for "."', async () => {
    put('shop/A.cs', 'class A { }');

    const { stdout } = await call(['import', '.'], { cwd: join(folder, 'shop') });

    expect(stdout).toContain('name: shop\n');
  });

  it('reads a file that is named, also one that a folder leaves out, and each file once', async () => {
    put('src/obj/Built.g.cs', 'class Built { }');
    put('src/Own.cs', 'class Own { }');

    const result = await run('src/obj/Built.g.cs', 'src', './src/Own.cs');

    expect(result.stderr).toBe('');
    expect(classesOf(result.stdout)).toEqual(['Built', 'Own']);
  });

  // Windows lets only some users make a link.
  it.skipIf(process.platform === 'win32')('does not follow symbolic links', async () => {
    put('elsewhere/Far.cs', 'class Far { }');
    put('src/Own.cs', 'class Own { }');
    symlinkSync(join(folder, 'elsewhere'), join(folder, 'src', 'folder'));
    symlinkSync(join(folder, 'elsewhere', 'Far.cs'), join(folder, 'src', 'Far.cs'));

    expect(classesOf((await run('src')).stdout)).toEqual(['Own']);
  });

  it('names what is not read, one line each with "/", and still writes', async () => {
    put('src/a/Broken.cs', 'class Broken {\n  public void Run( { }\n}\n');
    put('src/notes.txt', 'text');

    const { status, stderr } = await run('src', 'src/notes.txt');

    expect(status).toBe(0);
    expect(stderr).toBe(
      'src/a/Broken.cs:2: Syntax error: what is around it may be missing from the diagram\n' +
        'src/notes.txt:1: The file is left out: its language is not one that is read\n',
    );
  });

  it('exits 1 and writes nothing when no type is found', async () => {
    put('src/Empty.cs', 'using System;\n');

    const result = await run('src', '--out', 'out.uml.yaml');

    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: 'cartouche: No type was found; nothing is written.\n',
    });
    expect(existsSync(join(folder, 'out.uml.yaml'))).toBe(false);
  });

  it('exits 1 above the limit of types, which --max-types raises', async () => {
    put('A.cs', Array.from({ length: 201 }, (_, i) => `class C${i} { }`).join('\n'));

    const over = await run('A.cs');
    const raised = await run('A.cs', '--max-types', '201');

    expect({ status: over.status, stdout: over.stdout }).toEqual({ status: 1, stdout: '' });
    expect(over.stderr).toBe(
      'cartouche: The files declare 201 types, and a diagram takes at most 200. Choose fewer files, or raise the limit. --max-types <n> raises it.\n',
    );
    expect(raised.status).toBe(0);
    expect(classesOf(raised.stdout)).toHaveLength(201);
  });

  it('replaces an existing file only with --force', async () => {
    put('A.cs', 'class A { }');
    put('old.uml.yaml', 'old');

    const kept = await run('A.cs', '--out', 'old.uml.yaml');
    expect(kept.status).toBe(2);
    expect(kept.stderr).toContain('"old.uml.yaml" exists; --force replaces it.');
    expect(readFileSync(join(folder, 'old.uml.yaml'), 'utf8')).toBe('old');

    expect((await run('A.cs', '--out', 'old.uml.yaml', '--force')).status).toBe(0);
    expect(readFileSync(join(folder, 'old.uml.yaml'), 'utf8')).toContain('class-diagram');
  });

  it('writes members, and leaves out with --public-only and --without-members', async () => {
    put('A.cs', 'public class A { public int Open; int hidden; } class B { }');

    const all = await run('A.cs');
    const open = await run('A.cs', '--public-only');
    const bare = await run('A.cs', '--without-members');

    expect(all.stdout).toContain('name: hidden');
    expect(open.stdout).toContain('name: Open');
    expect(open.stdout).not.toContain('name: hidden');
    expect(classesOf(open.stdout)).toEqual(['A']);
    expect(bare.stdout).not.toContain('name: Open');
    expect(classesOf(bare.stdout)).toEqual(['A', 'B']);
  });

  it('writes relations, a dependency only with --dependencies, and they pass lint', async () => {
    put('A.cs', 'class B {} class C {} class A { B one; void Run(C c) {} }');

    const plain = await run('A.cs');
    const more = await run('A.cs', '--dependencies', '--out', 'a.uml.yaml');

    expect(plain.stdout).toContain('id: A/association/B/one');
    expect(plain.stdout).not.toContain('dependency');
    expect(more).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'a.uml.yaml'), 'utf8')).toContain('id: A/dependency/C');
    expect((await call(['lint', 'a.uml.yaml'], { cwd: folder })).stdout).toBe('');
  });

  it('says that no public type was found with --public-only', async () => {
    put('A.cs', 'class A { }');

    const result = await run('A.cs', '--public-only');

    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: 'cartouche: No public type was found; nothing is written.\n',
    });
  });

  it.each([
    [[], 'No files or folders.'],
    [['missing'], 'Cannot read "missing"'],
    [['A.cs', '--out', 'a.uml.json', '--force'], '"a.uml.json" is a name for JSON'],
    [['A.cs', '--max-types', '0'], '"--max-types" is a whole number from 1, not "0".'],
    [['A.cs', '--max-types', 'many'], '"--max-types" is a whole number from 1, not "many".'],
    [['A.cs', '--name', ''], '--name is empty.'],
    [['A.cs', '--to', 'yaml'], '"import" has no option "--to".'],
  ])('exits 2 on wrong use: %j', async (args, message) => {
    put('A.cs', 'class A { }');

    const { status, stdout, stderr } = await run(...args);

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(`cartouche: ${message}`);
  });

  it('is in the usage', async () => {
    const { stdout } = await call(['--help'], { cwd: folder });

    expect(stdout).toContain('cartouche import <files or folders> [--out <path>] [--name <text>]');
  });
});
