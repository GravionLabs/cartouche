// The plugins as the build of a documentation site uses them.

import { realpathSync } from 'node:fs';
import * as path from 'node:path';
import type { KindRegistry } from '@gravionlabs/cartouche-format';
import { filesInside } from './files';
import { type MarkdownItInstance, markdownIt } from './markdown-it';
import type { OnError, PageOptions } from './page';
import { type MarkdownFile, type MarkdownNode, remark } from './remark';

export interface SiteOptions {
  /**
   * Only diagram files below this folder are read, and a link that starts with `/` is seen from it.
   * Without it: the working directory.
   */
  readonly root?: string;
  /**
   * What happens with a diagram that cannot be shown: `message`, the default, puts the reason in its
   * place; `throw` throws an error, which ends the build of the site.
   */
  readonly onError?: OnError;
}

/** Draws the diagrams of the pages of a site; `env.path` is the file of a page, as VitePress sets it. */
export function siteMarkdownIt<T extends MarkdownItInstance>(
  md: T,
  registry: KindRegistry,
  options?: SiteOptions,
): T {
  const { page, ...site } = siteOptions(registry, options);
  return markdownIt(md, {
    ...site,
    page: (env) => page((env as { path?: unknown } | undefined)?.path),
  });
}

/** The same for a site that reads its pages with remark; `path` of the file is the file of a page. */
export function siteRemark(
  registry: KindRegistry,
  options?: SiteOptions,
): (tree: MarkdownNode, file: MarkdownFile) => undefined {
  const { page, ...site } = siteOptions(registry, options);
  return remark({ ...site, page: ({ path: file }) => page(file) });
}

/** What the plugins share; `page` is the file of a page from the path that its generator gives. */
function siteOptions(
  registry: KindRegistry,
  { root = '.', onError = 'message' }: SiteOptions = {},
): PageOptions & { readonly page: (file: unknown) => string | undefined } {
  const folder = path.resolve(root);
  // A generator may name the page by its real path when the root is a symbolic link.
  const folders = [folder, realPath(folder)];
  return {
    registry,
    files: filesInside(() => folders),
    page: (file) =>
      typeof file === 'string' && file !== '' ? path.resolve(folder, file) : undefined,
    place: 'the folder of the option root',
    onError,
  };
}

function realPath(folder: string): string {
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
}
