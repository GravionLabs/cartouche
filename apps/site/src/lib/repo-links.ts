// Adapted from apps/site/src/lib/repo-links.ts of GravionLabs/ariadne at 58d8016.
import { existsSync, statSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { isSitePage, routeOf } from './pages';

/** Where the repository is, for links to files that are not pages of the site. */
export const REPO_URL = 'https://github.com/GravionLabs/cartouche';
export const REPO_BRANCH = 'main';

/** What a link needs to know about the files of the repository; replaced in tests. */
export interface RepoFiles {
  /** `file`, `directory`, or null when there is nothing at that path of the repository. */
  kind(repoPath: string): 'file' | 'directory' | null;
}

/** The files of this repository on disk (`repoRoot` is its top folder). */
export function repoFilesOnDisk(repoRoot: string): RepoFiles {
  return {
    kind(repoPath) {
      const full = resolve(repoRoot, repoPath);
      if (!existsSync(full)) return null;
      return statSync(full).isDirectory() ? 'directory' : 'file';
    },
  };
}

/** Not a path of the repository: another site, an anchor, or an address on this site (`/app/`). */
const EXTERNAL = /^([a-z][a-z0-9+.-]*:|\/|#)/i;

/** A schema of a format, which the site serves below `schemas/`. */
const SCHEMA = /^docs\/specs\/([^/]+\.schema\.json)$/;

/** Whether the link leads to a schema of the built site, which is a file and not a page. */
export function isSchema(link: string, base: string): boolean {
  return link.startsWith(`${base.replace(/\/$/, '')}/schemas/`);
}

/**
 * The address of a link on the built site. `page` is the page with the link, relative to `docs`.
 * Starlight does not resolve `.md` links, so a link to a page becomes its route below `base`, and a
 * link to a schema its address below `schemas/`. A link to anything else in the repository (an
 * example, an ADR) leads to GitHub, because the site does not contain it. A root link (`/app/`) gets
 * `base`. A link that leads nowhere stays as it is, so the link check fails the build.
 */
export function siteLink(href: string, page: string, files: RepoFiles, base: string): string {
  const prefix = base.replace(/\/$/, '');
  if (href.startsWith('/') && !href.startsWith('//')) {
    return href.startsWith(`${prefix}/`) ? href : `${prefix}${href}`;
  }
  if (EXTERNAL.test(href)) return href;
  const [target, ...rest] = href.split(/(?=[?#])/);
  if (!target) return href;
  const suffix = rest.join('');
  const repoPath = posix
    .normalize(posix.join('docs', posix.dirname(page), target))
    .replace(/\/$/, '');
  if (repoPath.startsWith('../')) return href;
  const kind = files.kind(repoPath);
  if (!kind) return href;
  const schema = SCHEMA.exec(repoPath)?.[1];
  if (schema) return `${prefix}/schemas/${schema}${suffix}`;
  if (isSitePage(repoPath)) return `${prefix}${routeOf(repoPath.slice('docs/'.length))}${suffix}`;
  const view = kind === 'directory' ? 'tree' : 'blob';
  return `${REPO_URL}/${view}/${REPO_BRANCH}/${repoPath}${suffix}`;
}
