// The entry `@gravionlabs/cartouche/markdown-it` (ADR 0893). It runs in Node, where a site is built.

import {
  type MarkdownItInstance,
  type SiteOptions,
  siteMarkdownIt,
} from '@gravionlabs/cartouche-markdown';
import { kindRegistry } from './kinds';

export type { MarkdownItInstance, SiteOptions };

/**
 * A plugin of markdown-it: `md.use(cartoucheMarkdownIt, options)`. It draws the diagrams of a page, in
 * fences such as ` ```flow ` and behind image links to files such as `*.flow.yaml`, for light and for
 * dark themes; `@gravionlabs/cartouche/markdown.css` shows the picture that fits.
 */
export function cartoucheMarkdownIt<T extends MarkdownItInstance>(
  md: T,
  options: SiteOptions = {},
): T {
  return siteMarkdownIt(md, kindRegistry, options);
}
