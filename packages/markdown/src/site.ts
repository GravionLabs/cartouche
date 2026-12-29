// The plugin as the build of a documentation site uses it.

import { realpathSync } from 'node:fs';
import * as path from 'node:path';
import type { KindRegistry } from '@gravionlabs/cartouche-format';
import { type MarkdownItInstance, markdownIt, type OnError } from './markdown-it';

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
  { root = '.', onError = 'message' }: SiteOptions = {},
): T {
  const folder = path.resolve(root);
  // A generator may name the page by its real path when the root is a symbolic link.
  const folders = [folder, realPath(folder)];
  return markdownIt(md, {
    registry,
    folders: () => folders,
    page: (env) => {
      const page = (env as { path?: unknown } | undefined)?.path;
      return typeof page === 'string' && page !== '' ? path.resolve(folder, page) : undefined;
    },
    place: 'the folder of the option root',
    onError,
  });
}

function realPath(folder: string): string {
  try {
    return realpathSync(folder);
  } catch {
    return folder;
  }
}
