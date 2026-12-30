# Diagrams in documentation sites

A documentation site can draw the diagrams of its pages while it is built. Cartouche has a plugin of [remark](https://github.com/remarkjs/remark) for [Starlight](https://starlight.astro.build/) and one of [markdown-it](https://github.com/markdown-it/markdown-it) for [VitePress](https://vitepress.dev/). On the page this diagram is a picture; on GitHub the same block is readable YAML:

```uml
kind: class-diagram
version: 1
name: Pages of a site
classes:
  - id: page
    name: Page
    attributes:
      - { name: title, visibility: +, type: String }
  - id: diagram
    name: Diagram
    attributes:
      - { name: kind, visibility: +, type: String }
relations:
  - { id: page-diagram, kind: composition, from: page, to: diagram }
```

## What is drawn

A page has two ways to show a diagram, a fenced block with the language `uml`, `er`, `c4`, `mindmap`, `flow` or `dfd`, and an image link to a `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file:

````markdown
```uml
kind: class-diagram
version: 1
name: Order lines
classes:
  - id: order
    name: Order
```

![sign in](sign-in.uml.yaml)
````

Each diagram becomes two pictures, one for the light and one for the dark theme, and a stylesheet shows the one that fits. A link that starts with `/` is seen from the folder `root`, any other one from the folder of the page. GitHub shows no picture for a link to a diagram file.

## Install

The package is not on npm yet; this installs it from the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) into the project of the site. It needs Node 22.17 or later.

```sh
npm install https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

## Starlight

Astro 7 reads Markdown with remark only when it is told to: a remark plugin needs `unified` of `@astrojs/markdown-remark` as the Markdown processor.

```sh
npm install @astrojs/markdown-remark
```

In `astro.config.mjs`, add the plugin to the processor and the stylesheet to `customCss`:

```js
import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import { remarkCartouche } from '@gravionlabs/cartouche/remark';
import { defineConfig } from 'astro/config';

export default defineConfig({
  markdown: {
    processor: unified({ remarkPlugins: [[remarkCartouche, { onError: 'throw' }]] }),
  },
  integrations: [
    starlight({
      title: 'My docs',
      customCss: ['@gravionlabs/cartouche/markdown.css'],
    }),
  ],
});
```

## VitePress

In `.vitepress/config.mjs`, add the plugin to markdown-it:

```js
import { cartoucheMarkdownIt } from '@gravionlabs/cartouche/markdown-it';
import { defineConfig } from 'vitepress';

export default defineConfig({
  markdown: { config: (md) => void md.use(cartoucheMarkdownIt, { onError: 'throw' }) },
});
```

In `.vitepress/theme/index.js`, add the stylesheet to the default theme:

```js
import '@gravionlabs/cartouche/markdown.css';
import DefaultTheme from 'vitepress/theme';

export default DefaultTheme;
```

## Options

Both plugins take the same options:

| Option | Meaning |
| :-- | :-- |
| `root` | Only diagram files below this folder are read, and a link that starts with `/` is seen from it. Without it, it is the folder the build runs in. When the pages or the diagram files lie outside that folder, name the top folder of the repository. |
| `onError` | What a diagram that cannot be drawn does. `message`, the default, puts the reason in its place. `throw` throws an error that names the page and the diagram. |

With `throw`, the build of either generator fails on such a diagram.

For pages in `docs/` and a build that runs in `apps/site`, `root` is two folders up from the configuration file:

```js
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
// remarkPlugins: [[remarkCartouche, { root, onError: 'throw' }]]
```

## A changed diagram file

Astro keeps the pages it has rendered, so a changed diagram file alone does not draw an unchanged page again. `astro build --force` draws all of them; a dev server needs the page saved.
