// `cartouche export`, run as the built command of the package, on the samples of all kinds.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { openDocument } from '@gravionlabs/cartouche-format';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';
import { baseNameOf } from '../src/targets';

const packageDir = fileURLToPath(new URL('..', import.meta.url));
const examples = fileURLToPath(new URL('../../../docs/examples/', import.meta.url));
const shop = fileURLToPath(new URL('../../er/src/testing/shop.er.yaml', import.meta.url));
const samples = [
  ...readdirSync(examples)
    .filter((name) => name.endsWith('.uml.yaml'))
    .map((name) => join(examples, name)),
  shop,
  fileURLToPath(new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/activity-diagram/review.uml.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/component-diagram/shared.uml.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/use-case-diagram/library.uml.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/deployment-diagram/placed.uml.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/c4-diagram/container.c4.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/mindmap/launch.mindmap.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url)),
  fileURLToPath(new URL('../../../testdata/data-flow-diagram/payments.dfd.yaml', import.meta.url)),
].map((file) => {
  const { kind, model } = openDocument(readFileSync(file, 'utf8'), kindRegistry);
  const [name, ending] = basename(file).split(/\.(?=(?:uml|er|c4|mindmap|flow|dfd)\.yaml$)/) as [
    string,
    string,
  ];
  return { name, json: ending.replace('yaml', 'json'), file, kind, model };
});

let out: string;

function cartouche(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(packageDir, 'dist', 'cli.js'), ...args],
    { cwd: out },
  );
  return { status, stdout, stderr: stderr.toString() };
}

const written = (name: string) => readFileSync(join(out, name));

/** Width and height, from the header of a PNG. */
const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

/** The alpha of the first pixel of an RGBA PNG, which no filter of its row changes. */
function cornerAlpha(png: Buffer): number {
  expect([...png.subarray(24, 26)]).toEqual([8, 6]);
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  return inflateSync(Buffer.concat(data))[4]!;
}

type Theme = 'light' | 'dark' | 'auto';

/** An SVG of the theme `auto` with the colors its style gives it, without the style and its classes. */
function shownIn(scheme: 'light' | 'dark', svg: string): string {
  const [style, rules] = /<style>@media \(prefers-color-scheme:dark\)\{(.*)\}<\/style>\n/.exec(
    svg,
  )!;
  const dark = new Map(
    Array.from(rules!.matchAll(/\.([\w-]+)\{(\w+):(#\w+)\}/g), ([, name, property, color]) => [
      name!,
      { property: property!, color: color! },
    ]),
  );
  return svg.replace(style!, '').replace(/<[^<>]* class="[^<>]*>/g, (tag) => {
    const names = / class="([^"]*)"/.exec(tag)![1]!.split(' ');
    const own = names.filter((name) => !dark.has(name)).join(' ');
    const plain = tag.replace(/ class="[^"]*"/, own && ` class="${own}"`);
    return names.reduce((result, name) => {
      const rule = scheme === 'dark' && dark.get(name);
      return rule
        ? result.replace(
            new RegExp(` ${rule.property}="[^"]*"`),
            ` ${rule.property}="${rule.color}"`,
          )
        : result;
    }, plain);
  });
}

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'cartouche-export-'));
});

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

it('has a sample of every registered kind', () => {
  expect(new Set(samples.map(({ kind }) => kind.id))).toEqual(
    new Set(kindRegistry.all().map(({ id }) => id)),
  );
});

describe.each(samples)('cartouche export of $name', ({ name, json, file, kind, model }) => {
  it.each(['light', 'dark'] as const)('writes the SVG of its kind, %s', (theme) => {
    const target = `${name}.${theme}.svg`;

    const result = cartouche('export', file, '--to', 'svg', '--theme', theme, '--out', target);

    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(written(target).toString()).toBe(kind.svg(model, { theme }));
  });

  it('writes one SVG with the colors of both themes with --theme auto', () => {
    // Also of the picture of a comparison, here with everything of the sample added.
    const drawings = [
      (theme: Theme) => kind.svg(model, { theme }),
      (theme: Theme) => kind.diffSvg!(kind.create(name), model, { theme }),
    ];
    for (const draw of drawings) {
      expect(shownIn('light', draw('auto'))).toBe(draw('light'));
      expect(shownIn('dark', draw('auto'))).toBe(draw('dark'));
    }

    const result = cartouche('export', file, '--to', 'svg', '--theme', 'auto');
    expect(result).toMatchObject({ status: 0, stderr: '' });
    expect(result.stdout.toString()).toBe(drawings[0]!('auto'));
  });

  it.each(['light', 'dark'] as const)('leaves only the background out, %s', (theme) => {
    // Also of the picture of a comparison, here with everything of the sample added.
    const drawings = [
      (background?: 'none') => kind.svg(model, { theme, background }),
      (background?: 'none') => kind.diffSvg!(kind.create(name), model, { theme, background }),
    ];
    for (const draw of drawings) {
      const whole = draw();
      const [, x, y, width, height] = /viewBox="(\S+) (\S+) (\S+) (\S+)"/.exec(whole)!;
      const canvas = new RegExp(
        `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#\\w+"/>\n`,
      );

      expect(whole).toMatch(canvas);
      expect(draw('none')).toBe(whole.replace(canvas, ''));
    }

    const args = [file, '--to', 'svg', '--theme', theme, '--background', 'none'];
    expect(cartouche('export', ...args).stdout.toString()).toBe(drawings[0]!('none'));
  });

  it('writes a PNG of twice the size of the SVG, with its text, the same each time', () => {
    const svg = kind.svg(model, {});
    const [, width, height] = /width="([\d.]+)" height="([\d.]+)"/.exec(svg)!;

    expect(cartouche('export', file, '--to', 'png', '--out', `${name}.png`).status).toBe(0);
    const png = written(`${name}.png`);

    expect(png.subarray(0, 8).toString('latin1')).toBe('\x89PNG\r\n\x1a\n');
    pngSize(png).forEach((size, i) => {
      expect(Math.abs(size - 2 * Number([width, height][i]))).toBeLessThanOrEqual(2);
    });
    expect(cartouche('export', file, '--to', 'png').stdout.equals(png)).toBe(true);
  });

  it.each([
    ['mermaid', 'mermaid', 'mmd'],
    ['md', 'markdown', 'md'],
    ['json', 'json', json],
  ])('writes %s with the exporter of its kind', async (to, id, extension) => {
    const target = `${name}.${extension}`;

    expect(cartouche('export', file, '--to', to, '--out', target).status).toBe(0);

    const [expected] = await kind.exporters
      .find((exporter) => exporter.id === id)!
      .export(model, { baseName: name });
    expect(written(target).toString()).toBe(expected!.content);
  });
});

const plantUml = (kind: (typeof samples)[number]['kind']) =>
  kind.exporters.find(({ id }) => id === 'plantuml');

describe.each(samples.filter(({ kind }) => plantUml(kind)))(
  'cartouche export of $name to PlantUML',
  ({ name, file, kind, model }) => {
    it('writes it with the exporter of its kind', async () => {
      const target = `${name}.puml`;

      const result = cartouche('export', file, '--to', 'plantuml', '--out', target);

      expect(result).toMatchObject({ status: 0, stderr: '' });
      const [expected] = await plantUml(kind)!.export(model, { baseName: name });
      expect(written(target).toString()).toBe(expected!.content);
    });
  },
);

describe('cartouche export', () => {
  it('writes the PNG of an abstract method in italics that are not bold', async () => {
    writeFileSync(
      join(out, 'abstract.uml.yaml'),
      'kind: class-diagram\nversion: 1\nname: A\nclasses:\n  - id: a\n    name: A\n' +
        '    methods: [{ visibility: +, abstract: true, name: validate }]\n',
    );
    expect(cartouche('export', 'abstract.uml.yaml', '--to', 'svg', '--out', 'a.svg').status).toBe(
      0,
    );
    expect(cartouche('export', 'abstract.uml.yaml', '--to', 'png', '--out', 'a.png').status).toBe(
      0,
    );

    await initWasm(
      readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
    );
    const fonts = ['400Regular', '400Regular_Italic', '600SemiBold', '700Bold', '700Bold_Italic'];
    const fontBuffers = fonts.map((font) =>
      readFileSync(
        join(packageDir, `node_modules/@expo-google-fonts/inter/${font}/Inter_${font}.ttf`),
      ),
    );
    const expected = new Resvg(written('a.svg').toString(), {
      font: { fontBuffers, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
      fitTo: { mode: 'zoom', value: 2 },
    })
      .render()
      .asPng();

    expect(written('a.png').equals(expected)).toBe(true);
  });

  const [sample] = samples;
  const file = sample!.file;

  it('writes to standard output without --out', () => {
    const { status, stdout } = cartouche('export', file, '--to', 'svg');

    expect(status).toBe(0);
    expect(stdout.toString()).toBe(sample!.kind.svg(sample!.model, {}));
    expect(existsSync(join(out, `${sample!.name}.svg`))).toBe(false);
  });

  it('draws the letters with the font of the package', () => {
    const png = (label: string) => {
      writeFileSync(
        join(out, 'font.uml.yaml'),
        `kind: class-diagram\nversion: 1\nname: x\nclasses:\n  - id: a\n    name: ${label}\n`,
      );
      return cartouche('export', 'font.uml.yaml', '--to', 'png').stdout;
    };

    // Without a font no text is drawn, and both pictures would be the same.
    expect(png('MMMM').equals(png('iiii'))).toBe(false);
  });

  it.each([200, 500])('writes a reduced PNG of a class diagram with %i classes', (count) => {
    const ids = Array.from({ length: count }, (_, i) => i);
    writeFileSync(
      join(out, 'large.uml.yaml'),
      [
        'kind: class-diagram',
        'version: 1',
        'name: large',
        'classes:',
        ...ids.map((i) => `  - id: c${i}\n    name: Class${i}`),
        'relations:',
        ...ids
          .slice(1)
          .map(
            (i) =>
              `  - id: r${i}\n    from: c${i}\n    to: c${Math.floor((i - 1) / 8)}\n    kind: inheritance`,
          ),
        '',
      ].join('\n'),
    );

    const target = `large-${count}.png`;
    const result = cartouche('export', 'large.uml.yaml', '--to', 'png', '--out', target);

    expect(result.status).toBe(0);
    expect(result.stderr).toMatch(
      /^cartouche: The PNG is reduced to 0\.\d\d times the size of the SVG instead of 2, to stay within 16384 px per side\.\n$/,
    );
    expect(Math.max(...pngSize(written(target)))).toBe(16_384);

    const folder = `large-folder-${count}`;
    const into = cartouche('export', 'large.uml.yaml', '--to', 'png', '--out-dir', folder);

    expect(into.status).toBe(0);
    expect(into.stderr).toContain(`cartouche: "${join(folder, 'large.png')}" is reduced to 0.`);
    expect(written(join(folder, 'large.png')).equals(written(target))).toBe(true);
  });

  it('exits 1 with a short message when the renderer fails', () => {
    // The built command with a renderer that traps as `resvg` did for very large pictures.
    const trap =
      'WebAssembly.instantiate = async () => { throw new WebAssembly.RuntimeError("unreachable"); };';
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(trap)}`,
        join(packageDir, 'dist', 'cli.js'),
        'export',
        file,
        '--to',
        'png',
        '--out',
        'failed.png',
      ],
      { cwd: out, encoding: 'utf8' },
    );

    expect(status).toBe(1);
    expect(stderr).toBe('cartouche: The PNG could not be drawn: unreachable\n');
    expect(existsSync(join(out, 'failed.png'))).toBe(false);
  });

  it('names the file of each diagram that cannot be drawn into a folder', () => {
    // The built command with a renderer that traps as `resvg` did for very large pictures.
    const trap =
      'WebAssembly.instantiate = async () => { throw new WebAssembly.RuntimeError("unreachable"); };';
    const { status, stderr } = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(trap)}`,
        join(packageDir, 'dist', 'cli.js'),
        'export',
        file,
        '--to',
        'png',
        '--out-dir',
        'failed',
      ],
      { cwd: out, encoding: 'utf8' },
    );

    expect(status).toBe(1);
    expect(stderr).toContain(`cartouche: ${file}: The PNG could not be drawn: `);
    expect(existsSync(join(out, 'failed'))).toBe(false);
  });

  it.each([
    ['shop.c4.yaml', 'shop'],
    ['shop.c4.json', 'shop'],
    ['shop.mindmap.yaml', 'shop'],
    ['shop.mindmap.json', 'shop'],
    ['shop.flow.yaml', 'shop'],
    ['shop.flow.json', 'shop'],
    ['shop.dfd.yaml', 'shop'],
    ['shop.dfd.json', 'shop'],
    ['shop.uml.yaml', 'shop'],
    ['shop.er.json', 'shop'],
    ['shop.v2.svg', 'shop.v2'],
  ])('names what is written for %s "%s"', (file, name) => {
    expect(baseNameOf(file)).toBe(name);
  });

  it('names the picture of a Markdown page after --out', () => {
    cartouche('export', file, '--to', 'md', '--out', 'page.md');

    expect(written('page.md').toString()).toContain('page.svg');
  });

  it('is the light picture with --theme auto where a program does not know the media query', async () => {
    await initWasm(
      readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
    ).catch(() => undefined); // Another test has started it; it starts once.
    const pixels = (theme: Theme) =>
      Buffer.from(new Resvg(sample!.kind.svg(sample!.model, { theme })).render().pixels);

    expect(pixels('auto').equals(pixels('light'))).toBe(true);
    expect(pixels('auto').equals(pixels('dark'))).toBe(false);
  });

  it('writes a PNG with a transparent corner with --background none', () => {
    const alphaOfCorner = (...args: string[]) => {
      const { status, stdout } = cartouche('export', file, '--to', 'png', ...args);
      expect(status).toBe(0);
      return cornerAlpha(stdout);
    };

    expect(alphaOfCorner('--background', 'none')).toBe(0);
    expect(alphaOfCorner()).toBe(255);
  });

  it('replaces an existing file only with --force', () => {
    writeFileSync(join(out, 'taken.svg'), 'mine');

    const refused = cartouche('export', file, '--to', 'svg', '--out', 'taken.svg');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('"taken.svg" exists; --force replaces it.');
    expect(written('taken.svg').toString()).toBe('mine');

    expect(cartouche('export', file, '--to', 'svg', '--out', 'taken.svg', '--force').status).toBe(
      0,
    );
    expect(written('taken.svg').toString()).toMatch(/^<svg /);
  });

  it('exits 1 for an unreadable diagram and writes nothing', () => {
    writeFileSync(join(out, 'unknown.uml.yaml'), 'name: x\nkind: flow-chart\n');

    const result = cartouche('export', 'unknown.uml.yaml', '--to', 'svg', '--out', 'unknown.svg');

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^unknown\.uml\.yaml:2:7: error format: Unknown kind/);
    expect(existsSync(join(out, 'unknown.svg'))).toBe(false);
  });

  it.each([
    ['no file', ['--to', 'svg']],
    ['two files', [file, file, '--to', 'svg']],
    ['no --to', [file]],
    ['an unknown target', [file, '--to', 'pdf']],
    ['an unknown theme', [file, '--to', 'svg', '--theme', 'blue']],
    ['an option of lint', [file, '--to', 'svg', '--format', 'json']],
    ['a file that does not exist', ['missing.uml.yaml', '--to', 'svg']],
    ['a directory that does not exist', [file, '--to', 'svg', '--out', 'none/a.svg']],
  ])('exits 2 for %s', (_, args) => {
    const { status, stdout, stderr } = cartouche('export', ...args);

    expect(status).toBe(2);
    expect(stdout.toString()).toBe('');
    expect(stderr).toContain('cartouche export <file>');
  });
});
