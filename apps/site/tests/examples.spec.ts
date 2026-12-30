import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkExamples, examplesOf } from '../src/lib/examples';
import { isSitePage } from '../src/lib/pages';
import { guidePages, sidebarOf } from '../src/lib/sidebar';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const overview = readFileSync(join(repo, 'docs/guide/README.md'), 'utf8');
const example = (text: string) => [{ source: 'docs/guide/x.md', line: 10, text }];

describe('the examples of a page', () => {
  it('are its YAML and JSON blocks, with their line', () => {
    const page = [
      'Text',
      '```yaml',
      'kind: a',
      '```',
      '```sh',
      'cartouche lint x',
      '```',
      '  ~~~JSON',
      '  {',
      '    "kind": "b"',
      '  }',
      '  ~~~',
    ].join('\n');
    expect(examplesOf(page)).toEqual([
      { line: 3, text: 'kind: a\n' },
      { line: 9, text: '{\n  "kind": "b"\n}\n' },
    ]);
  });

  it('are not a block that is marked as a workflow', () => {
    expect(examplesOf('```yaml workflow\nname: a\n```\n```yaml\nkind: a\n```\n')).toEqual([
      { line: 5, text: 'kind: a\n' },
    ]);
  });

  it('are the blocks that the site draws, also with a word behind the language', () => {
    const page = ['uml', 'er', 'c4', 'mindmap', 'flow workflow']
      .map((language) => `\`\`\`${language}\nkind: a\n\`\`\`\n`)
      .join('');
    expect(examplesOf(page).map(({ line }) => line)).toEqual([2, 5, 8, 11, 14]);
  });

  it('are not a block in a language that is not drawn as it is written', () => {
    expect(examplesOf('```UML\nkind: a\n```\n```mermaid\nflowchart\n```\n')).toEqual([]);
  });

  it('are not the text of another block', () => {
    expect(examplesOf('````markdown\n```yaml\nkind: a\n```\n````\n')).toEqual([]);
  });
});

describe('the check of the examples', () => {
  it('passes what the pages show now', () => {
    expect(checkExamples(repo)).toBeGreaterThan(8);
  });

  it('fails at the line of the page', () => {
    const broken = 'kind: class-diagram\nversion: 1\nname: x\ncolour: red\n';
    expect(() => checkExamples(repo, example(broken))).toThrow(
      /docs\/guide\/x\.md:13:\d+: error format/,
    );
  });

  it('fails on a warning too', () => {
    const twice = [
      'kind: class-diagram',
      'version: 1',
      'name: x',
      'packages:',
      '  - id: p',
      '    name: P',
      'classes:',
      '  - id: a',
      '    name: A',
      '    package: p',
      '  - id: b',
      '    name: A',
      '    package: p',
      '',
    ].join('\n');
    expect(() => checkExamples(repo, example(twice))).toThrow('warning duplicate-class-name');
  });

  it('lets the block of a page name a file that is not there, but not a file', () => {
    const text = [
      'kind: sequence-diagram',
      'version: 1',
      'name: x',
      'participants:',
      '  - id: shop',
      '    name: Shop',
      '    kind: participant',
      'messages:',
      '  - id: pay',
      '    ref: Pay',
      '    over:',
      '      - shop',
      '    file: missing.uml.yaml',
      '',
    ].join('\n');
    expect(checkExamples(repo, example(text))).toBe(1);

    const folder = mkdtempSync(join(tmpdir(), 'named-file-'));
    try {
      const source = join(folder, 'x.uml.yaml');
      writeFileSync(source, text);
      const file = { source, line: 1, text, whole: true };
      expect(() => checkExamples(repo, [file])).toThrow('x.uml.yaml:9:5: warning file-not-found');

      writeFileSync(join(folder, 'missing.uml.yaml'), text.replace(/messages:[^]*/, ''));
      expect(checkExamples(repo, [file])).toBe(1);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('says how to build the command when it is missing', () => {
    const empty = mkdtempSync(join(tmpdir(), 'no-cli-'));
    expect(() => checkExamples(empty, [])).toThrow('build it first');
    rmSync(empty, { recursive: true });
  });
});

describe('the site', () => {
  it('lists the format of C4 diagrams and links it in the sidebar', () => {
    expect(isSitePage('docs/specs/c4-diagram-format.md')).toBe(true);
    const links = sidebarOf(overview).flatMap(({ items }) => items.map(({ link }) => link));
    expect(links).toContain('/specs/c4-diagram-format/');
  });

  it('lists the format of mind maps and links it in the sidebar', () => {
    expect(isSitePage('docs/specs/mindmap-format.md')).toBe(true);
    const links = sidebarOf(overview).flatMap(({ items }) => items.map(({ link }) => link));
    expect(links).toContain('/specs/mindmap-format/');
  });
});

describe('the site and flowcharts', () => {
  it('lists the format of flowcharts and links it in the sidebar', () => {
    expect(isSitePage('docs/specs/flowchart-format.md')).toBe(true);
    const links = sidebarOf(overview).flatMap(({ items }) => items.map(({ link }) => link));
    expect(links).toContain('/specs/flowchart-format/');
  });
});

describe('the site and data flow diagrams', () => {
  it('lists the format of data flow diagrams and links it in the sidebar', () => {
    expect(isSitePage('docs/specs/data-flow-diagram-format.md')).toBe(true);
    const links = sidebarOf(overview).flatMap(({ items }) => items.map(({ link }) => link));
    expect(links).toContain('/specs/data-flow-diagram-format/');
  });
});

describe('the guide', () => {
  it('has a page for each kind of diagram, the command line, the keys and accessibility', () => {
    expect(guidePages(overview).map(({ link }) => link)).toEqual(
      expect.arrayContaining(
        [
          'class-diagrams',
          'sequence-diagrams',
          'er-diagrams',
          'c4-diagrams',
          'mind-maps',
          'flowcharts',
          'command-line',
          'shortcuts',
          'accessibility',
        ].map((page) => `/guide/${page}/`),
      ),
    );
  });

  it('shows every picture of the editor in light and dark', () => {
    for (const { link } of guidePages(overview)) {
      const page = readFileSync(join(repo, 'docs', `${link.replace(/^\/|\/$/g, '')}.md`), 'utf8');
      const named = (theme: string) =>
        [...page.matchAll(new RegExp(`images/guide/([\\w-]+)-${theme}\\.png`, 'g'))].map(
          ([, name]) => name,
        );
      expect(named('dark')).toEqual(named('light'));
    }
  });
});
