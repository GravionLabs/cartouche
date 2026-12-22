// The pages stay where they are (`docs/` of the repository, outside `src/content/docs`): a content
// collection with a `glob` loader reads them in place.
// Adapted from apps/site/src/content.config.ts of GravionLabs/ariadne at 58d8016.
import { readFileSync } from 'node:fs';
import { docsSchema } from '@astrojs/starlight/schema';
import { helixSchema } from '@gravionlabs/helix-starlight/schema';
import { glob, type Loader } from 'astro/loaders';
import { defineCollection } from 'astro:content';
import { PAGE_PATTERN, pageId, titleOf } from './lib/pages';

const pages = glob({
  base: '../../docs',
  pattern: PAGE_PATTERN,
  generateId: ({ entry }) => pageId(entry),
});

/**
 * The glob loader, with the title taken from the first heading of a page: the Markdown of `docs` has
 * no front matter, so that it reads well on GitHub too.
 */
const docs: Loader = {
  name: 'cartouche-docs',
  load: (context) =>
    pages.load({
      ...context,
      parseData: (props) =>
        context.parseData({
          ...props,
          data: {
            ...props.data,
            title: props.data['title'] ?? titleOf(readFileSync(props.filePath!, 'utf8')),
          },
        }),
    }),
};

export const collections = {
  docs: defineCollection({ loader: docs, schema: docsSchema({ extend: helixSchema }) }),
};
