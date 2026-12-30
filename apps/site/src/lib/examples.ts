// Every example the site shows is checked with `cartouche lint` when the site is built: the YAML,
// JSON and diagram blocks of its pages, and the diagrams of `docs/examples` and `samples`.

import { spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fenceLanguages } from '@gravionlabs/cartouche-markdown';
import type { AstroIntegration } from 'astro';
import { kindRegistry } from './kinds';
import { PAGE_PATTERN } from './pages';

/** The command as it is built; `pnpm build` builds it before the site. */
export const CLI = 'packages/cartouche/dist/cli.js';

/** The languages of fenced blocks that may show a diagram as text. */
const TEXT_LANGUAGES = new Set(['yaml', 'yml', 'json']);
/** Those that the remark plugin of the site draws. */
const DRAWN_LANGUAGES = new Set(fenceLanguages(kindRegistry));

export interface Example {
  /** The line of the first line of the text in its file, 1-based. */
  readonly line: number;
  readonly text: string;
}

/**
 * The fenced blocks of a page that hold a diagram: YAML, JSON and those that are drawn, such as
 * ```` ```uml ````. A fence inside another fence is text of that one. A YAML block marked as a workflow
 * (```` ```yaml workflow ````) is one of GitHub Actions and holds no diagram.
 */
export function examplesOf(markdown: string): Example[] {
  const examples: Example[] = [];
  let open: {
    fence: string;
    indent: number;
    language: string;
    line: number;
    text: string[];
  } | null = null;
  markdown.split(/\r?\n/).forEach((line, index) => {
    const [, indent = '', fence, info = ''] = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!open) {
      if (fence) {
        const [first = '', ...marks] = info.trim().split(/\s+/);
        const name = first.toLowerCase();
        // The plugin takes the name as it is written, and draws a block whatever stands behind it.
        const language =
          DRAWN_LANGUAGES.has(first) || (TEXT_LANGUAGES.has(name) && !marks.includes('workflow'))
            ? name
            : '';
        open = { fence, indent: indent.length, language, line: index + 2, text: [] };
      }
    } else if (fence?.startsWith(open.fence) && info.trim() === '') {
      if (open.language) {
        examples.push({ line: open.line, text: `${open.text.join('\n')}\n` });
      }
      open = null;
    } else {
      // In a list the whole block is indented like its fence.
      open.text.push(line.slice(Math.min(open.indent, line.length - line.trimStart().length)));
    }
  });
  return examples;
}

interface Checked extends Example {
  /** The file of the repository the example is in. */
  readonly source: string;
  /** Whether the example is the whole file. It is then checked in its own folder. */
  readonly whole?: boolean;
}

/** What `cartouche lint` says of a file that is not there: a block of a page has none beside it. */
const FILE_NOT_FOUND = 'file-not-found';

function collect(repoRoot: string): Checked[] {
  const read = (source: string) => readFileSync(resolve(repoRoot, source), 'utf8');
  const pages = globSync(PAGE_PATTERN, { cwd: resolve(repoRoot, 'docs') })
    .sort()
    .flatMap((page) => {
      const source = `docs/${page.replaceAll('\\', '/')}`;
      return examplesOf(read(source)).map((example) => ({ source, ...example }));
    });
  const files = globSync(
    ['docs/examples/*.{uml,er}.yaml', 'samples/*.{uml,er,c4,mindmap,flow,dfd}.yaml'],
    {
      cwd: repoRoot,
    },
  )
    .sort()
    .map((source) => ({ source, line: 1, text: read(source), whole: true }));
  return [...pages, ...files];
}

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly severity: string;
  readonly code: string;
  readonly message: string;
}

/**
 * Runs `cartouche lint` over the examples and throws with every finding, at its place in the page.
 * An example has to be a whole diagram without any finding, also without warnings. Only the block of a
 * page may name a file that is not there.
 */
export function checkExamples(repoRoot: string, examples: readonly Checked[] = collect(repoRoot)) {
  const cli = resolve(repoRoot, CLI);
  if (!existsSync(cli)) {
    throw new Error(
      `${CLI} is missing: build it first (pnpm --filter @gravionlabs/cartouche build).`,
    );
  }
  if (examples.length === 0) return 0;
  const work = mkdtempSync(join(tmpdir(), 'cartouche-examples-'));
  try {
    const files = examples.map(({ source, text, whole }, index) => {
      if (whole) return resolve(repoRoot, source);
      const file = join(work, `${index}.uml.yaml`);
      writeFileSync(file, text);
      return file;
    });
    const run = spawnSync(process.execPath, [cli, 'lint', '--format', 'json', ...files], {
      encoding: 'utf8',
    });
    // 0 and 1 come with findings; anything else is no answer.
    if (run.status !== 0 && run.status !== 1) {
      throw new Error(`cartouche lint failed: ${run.error?.message ?? run.stderr}`);
    }
    const { findings: all } = JSON.parse(run.stdout) as { findings: Finding[] };
    const findings = all.filter(
      ({ file, code }) => code !== FILE_NOT_FOUND || examples[files.indexOf(file)]!.whole,
    );
    if (findings.length > 0) {
      const lines = findings.map(({ file, line, column, severity, code, message }) => {
        const { source, line: start } = examples[files.indexOf(file)]!;
        return `${source}:${start + line - 1}:${column}: ${severity} ${code}: ${message}`;
      });
      throw new Error(`Examples of the site do not pass cartouche lint:\n${lines.join('\n')}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return examples.length;
}

/** Fails the build of the site on an example that `cartouche lint` has something to say about. */
export function lintedExamples(repoRoot: string): AstroIntegration {
  return {
    name: 'cartouche-examples',
    hooks: {
      'astro:build:start': ({ logger }) => {
        logger.info(`${checkExamples(repoRoot)} examples pass cartouche lint`);
      },
    },
  };
}
