// The entry `@gravionlabs/cartouche/remark` (ADR 0893). It runs in Node, where a site is built.

import {
  type MarkdownFile,
  type MarkdownNode,
  type SiteOptions,
  siteRemark,
} from '@gravionlabs/cartouche-markdown';
import { kindRegistry } from './kinds';

export type { MarkdownFile, MarkdownNode, SiteOptions };

/**
 * A plugin of remark: `remarkPlugins: [[remarkCartouche, options]]`. It draws the diagrams of a page, in
 * fences such as ` ```flow ` and behind image links to files such as `*.flow.yaml`, for light and for
 * dark themes; `@gravionlabs/cartouche/markdown.css` shows the picture that fits.
 */
export function remarkCartouche(
  options?: SiteOptions,
): (tree: MarkdownNode, file: MarkdownFile) => undefined {
  return siteRemark(kindRegistry, options);
}
