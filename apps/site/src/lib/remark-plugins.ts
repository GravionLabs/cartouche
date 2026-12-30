// The remark plugins of the site, for its configuration and its tests.

import { type SiteOptions, siteRemark } from '@gravionlabs/cartouche-markdown';
import { kindRegistry } from './kinds';
import { remarkSite, type RemarkSiteOptions } from './remark-site';

/**
 * The plugin that `@gravionlabs/cartouche/remark` publishes, with the kinds of the site: the site does
 * not import the published package (ADR 0001).
 */
const remarkCartouche = (options: SiteOptions) => siteRemark(kindRegistry, options);

/**
 * The diagrams first: what they put in place of an image link to a diagram file is no image that the
 * plugin of the site has to find an address for. A diagram that cannot be drawn throws.
 */
export function remarkPlugins(options: RemarkSiteOptions) {
  return [
    [remarkCartouche, { root: options.repoRoot, onError: 'throw' }],
    [remarkSite, options],
  ] satisfies [unknown, unknown][];
}
