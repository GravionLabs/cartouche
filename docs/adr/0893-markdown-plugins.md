# ADR 0893: Markdown plugins

- Status: Accepted
- Date: 2026-12-29
- Issues: #893, #413
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md)

## Context

Only the Markdown preview of the VS Code extension draws diagrams in Markdown, and packages never import from `apps/` ([ADR 0001](0001-stack-workspace-and-packages.md)). Documentation sites shall draw them too ([Feature #413](https://github.com/GravionLabs/cartouche/issues/413)): those of others with the published package, and Cartouche's own. What a published package offers is hard to withdraw, so its entries are decided before they exist.

## Decision

The owner decided on 2026-12-29:

1. The source is **one private package**, `packages/markdown`, which the VS Code extension and the site use too.
2. The plugins are published as **entries of `@gravionlabs/cartouche`**: `/markdown-it`, `/remark` and the stylesheet `/markdown.css`. **No second package** is published.
3. A diagram on a page is **a pair of `<img>` with a `data:` URI**, one light and one dark. A stylesheet shows the one that fits the theme of the page.

Further, settled with the package:

4. The package **names no concrete kind**. The caller hands over a `KindRegistry`; the `filePatterns` of its kinds give the languages of the fences and the endings of the links: `*.flow.yaml` gives the fence `flow` and the ending `.flow.yaml`.
5. It imports neither `vscode` nor a site generator. What differs between the callers is an option: the registry, the folders that may be read, the file of the page and what the folders are called in a message.
6. Drawing a text has no I/O. One file, `files.ts`, reads diagram files, and only those inside the allowed folders, also behind symbolic links.
7. The classes on the page are `cartouche-diagram`, `cartouche-diagram-light`, `cartouche-diagram-dark` and `cartouche-diagram-error`.

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  markdown/   @gravionlabs/cartouche-markdown: the diagrams of a Markdown page; no framework
```

| From | May import |
| :-- | :-- |
| `markdown` | `format` |

`cartouche`, the extension host of `apps/vscode` and `apps/site` may import `markdown`; every other package and app, and the webview of `apps/vscode`, may not.

The package runs in Node and uses its APIs, but no DOM. So ADR 0001's "Only the command in `packages/cartouche` uses Node APIs" no longer holds: `markdown` does too, and with it the entries `/markdown-it` and `/remark`. The other functions of `@gravionlabs/cartouche` stay free of Node.

Published is still only `@gravionlabs/cartouche`, with the three entries of decision 2 beside those it has.

## Consequences

- The preview and the sites draw the same, and a fix of what may be read is made once.
- A picture cannot run or load anything, and its ids and styles cannot reach the page. In return its text cannot be selected or searched on the page, and links in it do not work.
- Each page holds every diagram twice, in light and in dark.
- A new kind is drawn in Markdown as soon as a program registers it.
- The entries, their options and the classes become a public interface once they are published; a change that breaks them needs a major version.

## Alternatives

- **A published package of its own** (`@gravionlabs/cartouche-markdown`). Smaller installs, but a second public name with its own releases, which is hard to withdraw.
- **The inline `<svg>`.** Its text could be selected, but its ids and styles would mix with those of the page, and the page would have to trust what is in the diagram.
- **One picture that follows `prefers-color-scheme`** (`theme: 'auto'`). Half the size, but it follows the system and not the switch for the theme that VS Code and most sites have.
