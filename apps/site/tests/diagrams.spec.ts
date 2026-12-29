import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import { remarkPlugins } from '../src/lib/remark-plugins';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const page = new URL('../../../docs/guide/documentation-sites.md', import.meta.url);

/** The HTML of a page, rendered with the plugins of the site as Astro runs them. */
async function render(markdown: string): Promise<string> {
  const processor = unified({
    remarkPlugins: remarkPlugins({ repoRoot, base: '/cartouche/' }),
  });
  const renderer = await processor.createRenderer({ syntaxHighlight: false });
  return (await renderer.render(markdown, { fileURL: page })).code;
}

const images = (html: string) =>
  [...html.matchAll(/<img class="(cartouche-diagram-\w+)" src="data:image\/svg\+xml;base64,/g)].map(
    ([, name]) => name,
  );

describe('the diagrams of the pages', () => {
  it('draws the fence of the guide page in light and dark, and leaves no code block', async () => {
    const html = await render(readFileSync(page, 'utf8'));

    expect(images(html)).toEqual(['cartouche-diagram-light', 'cartouche-diagram-dark']);
    expect(html).not.toContain('language-uml');
    // The fence inside the fence of Markdown stays text.
    expect(html).toContain('language-markdown');
  });

  it('draws a linked diagram file, which the plugin of the site does not take for an image', async () => {
    const html = await render('![order](../examples/place-order.uml.yaml)\n');

    expect(images(html)).toEqual(['cartouche-diagram-light', 'cartouche-diagram-dark']);
  });

  it('throws on a broken fence', async () => {
    await expect(render('```uml\nkind: class-diagram\nversion: 1\n```\n')).rejects.toThrow(
      'documentation-sites.md, diagram fence 1',
    );
  });
});
