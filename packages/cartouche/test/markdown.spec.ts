// The entry `/markdown-it` and its stylesheet: the plugin from the source, then the packed package in an
// empty project.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import MarkdownIt from 'markdown-it';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { kindRegistry } from '../src/kinds';
import { cartoucheMarkdownIt, type SiteOptions } from '../src/markdown-it';
import { installPacked, packageDir } from './pack';

const FLOW = `kind: flowchart
version: 1
name: Plan
nodes:
  - { id: a, text: Start }
`;
/** A color that no node may have, in line 5. */
const BROKEN = FLOW.replace('text: Start', 'text: Start, color: mauve');

let base: string;
/** The root of the site. */
let site: string;

function write(file: string, text: string): string {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'cartouche-site-'));
  site = join(base, 'site');
  mkdirSync(join(site, 'guide'), { recursive: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(base, { recursive: true, force: true });
});

const page = () => ({ path: join(site, 'guide', 'page.md') });
const render = (
  text: string,
  options: SiteOptions = { root: site },
  env: Record<string, unknown> = page(),
) => new MarkdownIt().use(cartoucheMarkdownIt, options).render(text, env);
const fence = (language: string, text: string) => `\`\`\`${language}\n${text}\`\`\`\n`;
const drawn = (alt: string) =>
  new RegExp(
    `<span class="cartouche-diagram"><img class="cartouche-diagram-light" src="data:image/svg\\+xml;base64,[\\w+/=]+" alt="${alt}"><img class="cartouche-diagram-dark" src="data:image/svg\\+xml;base64,[\\w+/=]+" alt="${alt}"></span>`,
  );

describe('every kind', () => {
  const LANGUAGES = {
    'class-diagram': 'uml',
    'sequence-diagram': 'uml',
    'state-diagram': 'uml',
    'activity-diagram': 'uml',
    'component-diagram': 'uml',
    'use-case-diagram': 'uml',
    'deployment-diagram': 'uml',
    'er-diagram': 'er',
    'c4-diagram': 'c4',
    mindmap: 'mindmap',
    flowchart: 'flow',
  };

  it('of the registry is in this table', () => {
    expect(kindRegistry.all().map(({ id }) => id)).toEqual(Object.keys(LANGUAGES));
  });

  it.each(Object.entries(LANGUAGES))('%s is drawn: a fence and a link of "%s"', (id, language) => {
    const kind = kindRegistry.all().find((one) => one.id === id)!;
    const text = kind.serialize(kind.create('Shop'));
    write(join(site, 'guide', `a.${language}.yaml`), text);

    expect(render(fence(language, text))).toMatch(drawn('Shop[^"]*'));
    expect(render(`![a](a.${language}.yaml)`)).toMatch(drawn('Shop[^"]*'));
  });
});

describe('a link', () => {
  const PLAN = drawn('Plan[^"]*');

  it.each([
    ['from the folder of the page', '../models/a.flow.yaml'],
    ['from the root, with a slash in front', '/models/a.flow.yaml'],
  ])('is seen %s', (_, link) => {
    write(join(site, 'models', 'a.flow.yaml'), FLOW);

    expect(render(`![a](${link})`)).toMatch(PLAN);
  });

  it.each([{}, { path: '' }])('is seen from the root without a page: %o', (env) => {
    write(join(site, 'a.flow.yaml'), FLOW);

    expect(render('![a](a.flow.yaml)', { root: site }, env)).toMatch(PLAN);
  });

  it('is seen from the working directory without the option root', () => {
    vi.spyOn(process, 'cwd').mockReturnValue(site);
    write(join(site, 'a.flow.yaml'), FLOW);

    expect(render('![a](/a.flow.yaml)', undefined)).toMatch(PLAN);
  });

  it('is drawn when the root is a symbolic link and the page is named by its real path', () => {
    const root = join(base, 'linked');
    symlinkSync(site, root, 'junction');
    write(join(site, 'guide', 'a.flow.yaml'), FLOW);

    expect(render('![a](a.flow.yaml)', { root })).toMatch(PLAN);
  });
});

describe('a file outside of the root', () => {
  const REFUSED =
    /^<p><span class="cartouche-diagram cartouche-diagram-error">Diagram: [^<]* cannot be read from the folder of the option root\.<\/span><\/p>\n$/;

  beforeEach(() => write(join(base, 'outside', 'secret.flow.yaml'), FLOW));

  it.each(['../../outside/secret.flow.yaml', '/../outside/secret.flow.yaml'])(
    'is not read: %s',
    (link) => expect(render(`![a](${link})`)).toMatch(REFUSED),
  );

  it('is not read by its absolute path', () => {
    expect(render(`![a](${join(base, 'outside', 'secret.flow.yaml')})`)).toMatch(REFUSED);
  });

  it('is not read through a symbolic link', () => {
    symlinkSync(join(base, 'outside'), join(site, 'guide', 'there'), 'junction');

    expect(render('![a](there/secret.flow.yaml)')).toMatch(REFUSED);
  });

  it('is not read from a page outside', () => {
    const env = { path: join(base, 'outside', 'page.md') };

    expect(render('![a](secret.flow.yaml)', { root: site }, env)).toMatch(REFUSED);
  });

  it('is not read when the root is missing', () => {
    expect(render('![a](a.flow.yaml)', { root: join(base, 'gone') })).toMatch(REFUSED);
  });
});

describe('onError', () => {
  const failing = (text: string, env?: Record<string, unknown>) => () =>
    render(text, { root: site, onError: 'throw' }, env);

  it('is a message with the line by default, and the rest of the page is drawn', () => {
    const html = render(`${fence('flow', BROKEN)}\nAfter\n\n${fence('flow', FLOW)}`);

    expect(html).toContain('cartouche-diagram-error">Diagram, line 5: nodes[0].color');
    expect(html).toContain('<p>After</p>');
    expect(html).toMatch(drawn('Plan[^"]*'));
  });

  it('throws an error with the page, the number of the diagram fence, the line and the reason', () => {
    const text = `${fence('flow', FLOW)}\n${fence('yaml', FLOW)}\n- ${fence('flow', BROKEN).replaceAll('\n', '\n  ')}`;

    expect(failing(text)).toThrow(
      `${page().path}, diagram fence 2, line 5 of the diagram: nodes[0].color`,
    );
  });

  it('throws an error with the page, the link, the line and the reason', () => {
    write(join(site, 'guide', 'a.flow.yaml'), BROKEN);

    expect(failing('![a](a.flow.yaml)')).toThrow(
      `${page().path}, diagram link a.flow.yaml, line 5 of the diagram: nodes[0].color`,
    );
  });

  it('throws for a file that cannot be read, also without a page', () => {
    expect(failing('![a](gone.flow.yaml)', {})).toThrow(
      'Page without a file, diagram link gone.flow.yaml: gone.flow.yaml cannot be read from the folder of the option root.',
    );
  });

  it('throws again when the page is rendered again', () => {
    const md = new MarkdownIt().use(cartoucheMarkdownIt, { root: site, onError: 'throw' });
    const again = () => md.render(fence('flow', BROKEN), page());

    expect(again).toThrow('diagram fence 1');
    expect(again).toThrow('diagram fence 1');
  });

  it('draws a page without a mistake with throw, too', () => {
    expect(failing(fence('flow', FLOW))()).toMatch(drawn('Plan[^"]*'));
  });
});

describe('the braces of a Vue template', () => {
  const ESCAPED = '&#123;&#123; total &#125;&#125;';

  it('are escaped in a name and a description', () => {
    const text = FLOW.replace('name: Plan', "name: '{{ total }}'\ndescription: 'So {{ total }}'");
    const html = render(fence('flow', text));

    expect(html).toMatch(drawn(`${ESCAPED}[^"]*So ${ESCAPED}[^"]*`));
    expect(html).not.toMatch(/[{}]/);
  });

  it('are escaped in a message about a diagram and about a link', () => {
    const html = render(`${fence('flow', "kind: '{{ total }}'\n")}\n![a](<{{ total }}.flow.yaml>)`);

    expect(html.split(ESCAPED)).toHaveLength(3);
    expect(html).not.toMatch(/[{}]/);
  });
});

describe('the packed package in an empty project', () => {
  let project: string;
  let installed: string;

  beforeAll(() => {
    project = mkdtempSync(join(tmpdir(), 'cartouche-markdown-'));
    installed = installPacked(project);
    write(join(project, 'package.json'), '{ "name": "consumer", "type": "module" }\n');
    // What the project has of its own, from the workspace's install.
    for (const name of ['markdown-it', 'typescript']) {
      symlinkSync(
        join(packageDir, 'node_modules', name),
        join(project, 'node_modules', name),
        'junction',
      );
    }
  });

  afterAll(() => {
    if (project) rmSync(project, { recursive: true, force: true });
  });

  const node = (...args: string[]) =>
    execFileSync(process.execPath, args, { cwd: project, encoding: 'utf8', stdio: 'pipe' });

  it('draws the fence and the link of a page', () => {
    write(join(project, 'a.flow.yaml'), FLOW.replace('Plan', 'Linked'));
    write(join(project, 'page.md'), `${fence('flow', FLOW)}\n![a](a.flow.yaml)\n`);
    write(
      join(project, 'draw.js'),
      `import { readFileSync } from 'node:fs';
import { cartoucheMarkdownIt } from '@gravionlabs/cartouche/markdown-it';
import MarkdownIt from 'markdown-it';
const md = new MarkdownIt().use(cartoucheMarkdownIt, { onError: 'throw' });
console.log(md.render(readFileSync('page.md', 'utf8'), { path: 'page.md' }));
`,
    );
    const html = node('draw.js');

    expect(html).toMatch(drawn('Plan[^"]*'));
    expect(html).toMatch(drawn('Linked[^"]*'));
  });

  it('has declarations that need no types of Node or markdown-it', () => {
    write(
      join(project, 'config.ts'),
      `import { cartoucheMarkdownIt, type SiteOptions } from '@gravionlabs/cartouche/markdown-it';
import MarkdownIt from 'markdown-it';
const options: SiteOptions = { root: 'docs', onError: 'throw' };
new MarkdownIt().use(cartoucheMarkdownIt, options).use(cartoucheMarkdownIt);
// @ts-expect-error: no such value
new MarkdownIt().use(cartoucheMarkdownIt, { onError: 'ignore' });
`,
    );
    const compilerOptions = {
      strict: true,
      skipLibCheck: false,
      noEmit: true,
      target: 'ES2022',
      module: 'NodeNext',
      lib: ['ES2022'],
      types: [],
    };
    write(
      join(project, 'tsconfig.json'),
      JSON.stringify({ compilerOptions, files: ['config.ts'] }),
    );

    expect(node(join('node_modules', 'typescript', 'bin', 'tsc'), '-p', '.')).toBe('');
  });

  it.each([
    ['index.js', 2],
    ['viewer/index.js', 1],
  ])('loads nothing of the plugin with %s', (entry, files) => {
    const loaded = new Map<string, string>();
    const load = (file: string) => {
      if (loaded.has(file)) return;
      const code = readFileSync(file, 'utf8');
      loaded.set(file, code);
      for (const [, name] of code.matchAll(/^(?:import|export)\b[^;]*?"(\.[^"]+)";$/gm)) {
        load(join(dirname(file), name!));
      }
    };
    const dist = join(installed, 'dist');
    // The mark that is looked for is in the plugin.
    expect(readFileSync(join(dist, 'markdown-it.js'), 'utf8')).toContain('cartouche-diagram-error');
    load(join(dist, entry));

    const code = [...loaded.values()].join('');
    expect(code).not.toContain('cartouche-diagram-error');
    expect(code).not.toContain('"node:');
    // The walk went into the files that entries share, so that nothing could hide there.
    expect(loaded.size).toBeGreaterThanOrEqual(files);
  });

  it('has its stylesheet, which no bundler may drop', () => {
    const { sideEffects } = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as {
      sideEffects: string[];
    };
    write(
      join(project, 'style.js'),
      "console.log(import.meta.resolve('@gravionlabs/cartouche/markdown.css'));",
    );
    const css = readFileSync(new URL(node('style.js').trim()), 'utf8');

    expect(sideEffects).toEqual(['./dist/markdown.css']);
    expect(css).toContain('.cartouche-diagram-dark');
  });
});
