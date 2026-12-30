// The built command, from the package that `npm pack` makes, installed outside the workspace: what only
// the package and the process can show. The rules of the command are tested in command-*.spec.ts.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installPacked } from './pack';

let project: string;
let installed: string;

const VALID = `kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
`;

/** An unknown class in line 9. */
const BROKEN = `${VALID}relations:
  - id: places
    kind: association
    from: customer
    to: order
`;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-'));
  installed = installPacked(project);

  writeFileSync(join(project, 'valid.uml.yaml'), VALID);
  writeFileSync(join(project, 'broken.uml.yaml'), BROKEN);
});

afterAll(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

function piped(input: string, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(installed, 'dist', 'cli.js'), ...args],
    { cwd: project, encoding: 'utf8', input },
  );
  return { status, stdout, stderr };
}

const cartouche = (...args: string[]) => piped('', ...args);

describe('cartouche', () => {
  it('says nothing about a file without findings and exits 0', () => {
    expect(cartouche('lint', 'valid.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('prints a finding with file and line and exits 1', () => {
    const { status, stdout } = cartouche('lint', 'broken.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toBe(
      'broken.uml.yaml:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
    );
  });

  it('exits 2 on wrong use, with the usage on standard error', () => {
    const { status, stdout, stderr } = cartouche('lint', 'missing.uml.yaml');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toMatch(
      /^cartouche: No file matches "missing\.uml\.yaml"\.\n\nUsage: cartouche lint/,
    );
  });

  it('writes all of a large export into a pipe', () => {
    const classes = Array.from({ length: 2000 }, (_, i) => `  - id: c${i}\n    name: Class${i}\n`);
    writeFileSync(
      join(project, 'large.uml.yaml'),
      `kind: class-diagram\nversion: 1\nname: Large\nclasses:\n${classes.join('')}`,
    );
    const args = ['export', 'large.uml.yaml', '--to', 'json'];
    expect(cartouche(...args, '--out', 'large.uml.json').status).toBe(0);
    const written = readFileSync(join(project, 'large.uml.json'), 'utf8');
    // More than a pipe holds at once.
    expect(written.length).toBeGreaterThan(100_000);

    expect(cartouche(...args)).toEqual({ status: 0, stdout: written, stderr: '' });
  });

  it('converts a Mermaid file into a diagram without findings', () => {
    writeFileSync(
      join(project, 'shop.mmd'),
      'classDiagram\n  class Order\n  class Line\n  Order *-- Line\n',
    );

    expect(cartouche('convert', 'shop.mmd', '--to', 'yaml', '--out', 'shop.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'shop.uml.yaml'), 'utf8')).toContain('name: shop');
    expect(cartouche('lint', 'shop.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('imports a folder of C# with the grammar of the package', () => {
    cpSync(
      fileURLToPath(new URL('../../../testdata/code/csharp', import.meta.url)),
      join(project, 'csharp'),
      { recursive: true },
    );

    const { status, stdout, stderr } = cartouche('import', 'csharp', '--out', 'code.uml.yaml');

    expect({ status, stdout }).toEqual({ status: 0, stdout: '' });
    expect(stderr).toMatch(/^csharp\/Broken\.cs:\d+: Syntax error/m);
    expect(readFileSync(join(project, 'code.uml.yaml'), 'utf8')).toContain(
      'id: Shop.Orders.Order\n',
    );
    expect(cartouche('lint', 'code.uml.yaml')).toMatchObject({ status: 0 });
  });

  it('runs lint and export without the parser and its grammar', () => {
    const parts = [
      join(project, 'node_modules', 'web-tree-sitter'),
      join(installed, 'dist', 'tree-sitter-c_sharp.wasm'),
    ];
    for (const part of parts) renameSync(part, `${part}.away`);
    try {
      expect(cartouche('lint', 'valid.uml.yaml').status).toBe(0);
      expect(cartouche('export', 'valid.uml.yaml', '--to', 'svg').status).toBe(0);
    } finally {
      for (const part of parts) renameSync(`${part}.away`, part);
    }
  });

  it('says what changed between two diagrams and exits 1', () => {
    writeFileSync(join(project, 'renamed.uml.yaml'), VALID.replace('name: Order', 'name: Bill'));

    expect(cartouche('diff', 'valid.uml.yaml', 'renamed.uml.yaml')).toEqual({
      status: 1,
      stdout: 'changed class "Bill": name "Order" → "Bill"\n',
      stderr: '',
    });
  });

  it('reads a diagram from standard input', () => {
    expect(piped(BROKEN, 'lint', '-')).toEqual({
      status: 1,
      stdout:
        '<stdin>:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
      stderr: '',
    });
  });

  it('prints the version of its package for --version', () => {
    const out = join(project, 'release');
    execFileSync(process.execPath, [
      fileURLToPath(new URL('../package.mjs', import.meta.url)),
      '1.2.3-rc004',
      '--no-build',
      '--out',
      out,
    ]);
    // The same file under a name that stays, for a link to the latest release.
    expect(readdirSync(out).sort()).toEqual([
      'cartouche.tgz',
      'gravionlabs-cartouche-1.2.3-rc004.tgz',
    ]);
    execFileSync('tar', ['-xzf', join(out, 'cartouche.tgz'), '-C', out]);
    symlinkSync(join(project, 'node_modules'), join(out, 'node_modules'), 'junction');
    const packed = spawnSync(
      process.execPath,
      [join(out, 'package', 'dist', 'cli.js'), '--version'],
      { encoding: 'utf8' },
    );

    expect(packed.stderr).toBe('');
    expect(packed.stdout).toBe('1.2.3-rc004\n');
    expect(cartouche('--version')).toMatchObject({
      status: 0,
      stdout: '0.0.0\n',
    });
  });

  it('prints its usage for --help', () => {
    const { status, stdout } = cartouche('--help');

    expect(status).toBe(0);
    expect(stdout).toContain('Usage: cartouche lint');
  });
});

describe('the package', () => {
  const specs = fileURLToPath(new URL('../../../docs/specs/', import.meta.url));
  const schemas = readdirSync(specs).filter((file) => file.endsWith('.schema.json'));

  it.each(schemas)('exports %s', (file) => {
    const { resolve } = createRequire(join(project, 'package.json'));
    const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

    expect(read(resolve(`@gravionlabs/cartouche/${file}`))).toEqual(read(join(specs, file)));
  });

  it('has a bin that npm can link and the licenses', () => {
    expect(readFileSync(join(installed, 'dist', 'cli.js'), 'utf8')).toMatch(
      /^#!\/usr\/bin\/env node\n/,
    );
    for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) {
      expect(readFileSync(join(installed, file), 'utf8')).not.toBe('');
    }
  });

  it('draws a PNG with what an install has', () => {
    const { status, stderr } = cartouche(
      'export',
      'valid.uml.yaml',
      '--to',
      'png',
      '--out',
      'v.png',
    );

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(readFileSync(join(project, 'v.png')).subarray(1, 4).toString()).toBe('PNG');
    expect(readFileSync(join(installed, 'dist', 'fonts', 'LICENSE'), 'utf8')).not.toBe('');
  });

  it('draws a PNG of a flowchart', () => {
    copyFileSync(
      fileURLToPath(new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url)),
      join(project, 'shapes.flow.yaml'),
    );

    const { status, stderr } = cartouche(
      'export',
      'shapes.flow.yaml',
      '--to',
      'png',
      '--out',
      'f.png',
    );

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(readFileSync(join(project, 'f.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('draws a PNG of a data flow diagram', () => {
    copyFileSync(
      fileURLToPath(new URL('../../../testdata/data-flow-diagram/shop.dfd.yaml', import.meta.url)),
      join(project, 'shop.dfd.yaml'),
    );

    const { status, stderr } = cartouche(
      'export',
      'shop.dfd.yaml',
      '--to',
      'png',
      '--out',
      'd.png',
    );

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(readFileSync(join(project, 'd.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('offers its functions to other programs', () => {
    const script = `
      import { openDocument, kindRegistry, lintDocument } from '@gravionlabs/cartouche';
      import { readFileSync } from 'node:fs';
      const text = readFileSync('broken.uml.yaml', 'utf8');
      const { kind, model } = openDocument(text, kindRegistry);
      console.log(kind.serialize(model).split('\\n')[0]);
      console.log(lintDocument(text)[0].code);
    `;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: project,
      encoding: 'utf8',
    });

    expect(output).toBe('kind: class-diagram\nunknown-class\n');
  });

  it('has types that need nothing of the workspace', () => {
    writeFileSync(
      join(project, 'use.ts'),
      `import { lintDocument, classDiagramKind, type ClassDiagram } from '@gravionlabs/cartouche';
export const model: ClassDiagram = classDiagramKind.create('x');
export const line: number | undefined = lintDocument('')[0]?.line;
`,
    );
    writeFileSync(
      join(project, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'nodenext',
          target: 'es2022',
          types: [],
        },
        files: ['use.ts'],
      }),
    );
    writeFileSync(join(project, 'package.json'), '{ "type": "module" }');
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
    const { status, stdout } = spawnSync(process.execPath, [tsc, '-p', '.'], {
      cwd: project,
      encoding: 'utf8',
    });

    expect(stdout).toBe('');
    expect(status).toBe(0);
  });

  // Also named one by one: a kind that lost its file in docs/specs/ would drop out of the list above.
  it.each([
    ['state-diagram', 'states'],
    ['activity-diagram', 'nodes'],
    ['component-diagram', 'elements'],
    ['use-case-diagram', 'elements'],
    ['er-diagram', 'entities'],
  ])('ships the schema of the format %s', (name, property) => {
    const schema = JSON.parse(readFileSync(join(installed, `dist/${name}.schema.json`), 'utf8'));

    expect(schema).toHaveProperty(`properties.${property}`);
  });

  it('is exported by the package', async () => {
    const api = await import('../src/index');
    const sample = readFileSync(
      fileURLToPath(new URL('../../../testdata/deployment-diagram/shop.uml.yaml', import.meta.url)),
      'utf8',
    );

    const model = api.parseDeploymentDiagram(sample);

    expect(api.deploymentDiagramKind.id).toBe('deployment-diagram');
    expect(api.validateDeploymentDiagram(model)).toEqual([]);
    expect(api.layoutDeploymentDiagram(model).elements.size).toBeGreaterThan(0);
    expect(api.serializeDeploymentDiagram(model)).toMatch(/^kind: deployment-diagram\n/);
    expect(api.renderDeploymentDiagramMermaid(model)).toMatch(/flowchart /);
    expect(api.renderDeploymentDiagramPlantUml(model)).toMatch(/^@startuml\n/);
    expect(api.renderDeploymentDiagramMarkdown(model, { baseName: 'shop' })).toMatch(/shop\.svg/);
  });
});
