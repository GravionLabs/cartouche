/** Which files of `docs` are pages of the site, and at which address each one is. */
// Adapted from apps/site/src/lib/pages.ts of GravionLabs/ariadne at 58d8016.

/**
 * The pages, relative to `docs`: the home page, the guide and the file formats. The decisions and the
 * examples stay on GitHub; the schemas are served as files (see `assets.ts`).
 */
export const PAGE_PATTERN = [
  'index.md',
  'guide/**/*.md',
  'specs/class-diagram-format.md',
  'specs/sequence-diagram-format.md',
  'specs/er-diagram-format.md',
  'specs/state-diagram-format.md',
  'specs/activity-diagram-format.md',
  'specs/component-diagram-format.md',
  'specs/use-case-diagram-format.md',
  'specs/deployment-diagram-format.md',
  'specs/c4-diagram-format.md',
  'specs/mindmap-format.md',
  'specs/flowchart-format.md',
  'specs/data-flow-diagram-format.md',
];

/** Whether the file at this path of the repository is a page of the site. */
export function isSitePage(repoPath: string): boolean {
  return (
    repoPath === 'docs/index.md' ||
    (repoPath.startsWith('docs/guide/') && repoPath.endsWith('.md')) ||
    PAGE_PATTERN.slice(2).includes(repoPath.slice('docs/'.length))
  );
}

/**
 * The id of the page of a file (`guide/getting-started.md` gives `guide/getting-started`).
 * `docs/index.md` is the home page, and `guide/README.md`, which GitHub shows for the folder, is the
 * home of the guide.
 */
export function pageId(entry: string): string {
  return entry.replace(/\.md$/, '').replace(/^guide\/README$/, 'guide/index');
}

/** The path of the page of a file below the `base`: `/`, `/guide/`, `/guide/getting-started/`. */
export function routeOf(entry: string): string {
  const path = pageId(entry).replace(/(^|\/)index$/, '$1');
  return `/${path}${path === '' || path.endsWith('/') ? '' : '/'}`;
}

/** The title of a page without one in its front matter: its first `# ` heading. */
export function titleOf(markdown: string): string | undefined {
  return /^#\s+(.+?)\s*$/m.exec(markdown)?.[1]?.replaceAll('`', '');
}
