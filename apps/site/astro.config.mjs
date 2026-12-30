// The public site: Astro Starlight with the Helix theme, reading `docs/` in place.
// Adapted from apps/site/astro.config.mjs of GravionLabs/ariadne at 58d8016.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import helixStarlight from '@gravionlabs/helix-starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';
import { siteAssets } from './src/lib/assets';
import { lintedExamples } from './src/lib/examples';
import { remarkPlugins } from './src/lib/remark-plugins';
import { isSchema, REPO_URL } from './src/lib/repo-links';
import { baseOf, isApp, NAV, OPEN_CURRENT_GROUP, sidebarOf } from './src/lib/sidebar';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
// `/<repository>/` on GitHub Pages.
const base = baseOf(process.env['SITE_BASE']);
const readme = readFileSync(new URL('../../docs/guide/README.md', import.meta.url), 'utf8');
// The picture of a shared link (`.github/social-preview.png`, an asset of `siteAssets`); crawlers
// take an absolute address only.
const SOCIAL_IMAGE = `https://gravionlabs.github.io${base}social-preview.png`;

export default defineConfig({
  site: 'https://gravionlabs.github.io',
  base,
  // Each page is the `index.html` of its folder, which every static server finds.
  trailingSlash: 'always',
  markdown: {
    // Astro 7 defaults to Sätteri; remark plugins need the unified processor. Quotes and dashes stay
    // as written.
    processor: unified({ remarkPlugins: remarkPlugins({ repoRoot, base }), smartypants: false }),
  },
  integrations: [
    starlight({
      title: 'Cartouche',
      description:
        'UML class, sequence, state, activity, component, use case and deployment diagrams, entity-relationship diagrams, C4 diagrams, mind maps and flowcharts as small YAML files, kept in git next to the code they describe.',
      favicon: '/logo.svg',
      // Starlight writes `twitter:card` (`summary_large_image`) by itself, but names no picture.
      head: [
        { tag: 'meta', attrs: { property: 'og:image', content: SOCIAL_IMAGE } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: SOCIAL_IMAGE } },
        { tag: 'script', content: OPEN_CURRENT_GROUP },
      ],
      social: [{ icon: 'github', label: 'GitHub', href: REPO_URL }],
      // Resolved against the path of a page from this folder (`../../docs/…`).
      // Shows the light or the dark picture of a diagram of a page.
      customCss: ['@gravionlabs/cartouche-markdown/diagram.css'],
      editLink: { baseUrl: `${REPO_URL}/edit/main/apps/site/` },
      sidebar: sidebarOf(readme),
      components: { Hero: './src/components/Hero.astro' },
      plugins: [
        // The navy of the icon; on dark ground a lighter step of it.
        helixStarlight({
          brand: { light: '#2b3f9e', dark: '#8e9ff0' },
          logo: '../../assets/icon/icon.svg',
          nav: [...NAV, { text: 'GitHub', link: REPO_URL }],
          footer: 'Released under the MIT or Apache-2.0 license.',
        }),
        // A link that leads nowhere fails the build. The web app is not a page of this site: it is
        // put next to it after the build, and the schemas are files and not pages.
        starlightLinksValidator({
          exclude: ({ link }) => isApp(link, base) || isSchema(link, base),
        }),
      ],
    }),
    siteAssets(repoRoot),
    lintedExamples(repoRoot),
  ],
});
