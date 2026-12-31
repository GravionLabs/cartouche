# What stays stable

From version 1.0.0 on, what this page lists stays in every 1.x: an update within 1.x does not break it. Only a new major version, 2.0.0, may remove, rename or change it. What this page does not list is not promised, even when it works today.

The releases before 1.0.0 (0.x) promise only [the files](#your-files).

## Your files

- **Every 1.x opens the files of every earlier release**, also those of 0.x, of every kind of diagram, and they mean what they meant before.
- The formats still grow in a minor version, with new fields and new values. Only a breaking change raises the `version` in a file, and every later 1.x still reads the version before.
- **An older Cartouche refuses a newer file** that has something it does not know: a field, a value or a higher `version`. It says what it does not know and changes nothing in the file. A newer file without anything new opens.
- Saving writes the newest `version` of the format. After that, an older Cartouche may no longer open the file.

So people who share files should use a Cartouche at least as new as the one that wrote them. The reasons are in [ADR 1134](../adr/1134-formats-from-1-0-on.md).

## What stays in 1.x

| Part | What stays |
| :-- | :-- |
| [Command line](command-line.md) | the commands `lint`, `export`, `convert`, `import` and `diff`, their documented options with their defaults, and their exit codes |
| Output for other programs | the form of a line of [`lint`](command-line.md#check) and of its [annotations](command-line.md#annotations), the fields of a finding in [`lint --format json`](command-line.md#findings-as-json), and the fields of [`diff --format json`](../../packages/cartouche/README.md) |
| [Lint rules](lint-rules.md) | the code of a rule, what it means and its severity |
| [GitHub action](command-line.md#in-github-actions) | its inputs with their defaults and its outputs; without `version` and a tag of a release, an action of 1.x installs a release of 1.x, the newest one, once there is one |
| [Package `@gravionlabs/cartouche`](../../packages/cartouche/README.md) | the functions its README names, the names of the TypeScript types it exports and the JSON schemas, under the same import paths |
| [Plugins for documentation sites](documentation-sites.md) | `cartoucheMarkdownIt` and `remarkCartouche`, the options `root` and `onError`, and the stylesheet `markdown.css` |
| [Viewer](../../packages/cartouche/README.md#viewer) | `defineCartoucheDiagram` and the element `<cartouche-diagram>` with the attributes, properties, methods, events and their details, `--cartouche-*` CSS properties and parts that its README describes |
| [Viewer for Angular](../../packages/cartouche/README.md#angular) | the component `CartoucheDiagram` with its documented inputs and outputs, and `provideCartoucheViewer` with `theme` |
| [VS Code extension](vscode.md) | what its documented commands do, [their ids and the editor id](vscode.md#ids) `cartouche.diagram`, and the setting `cartouche.defaultView` with its values and its default |
| [Container image](../self-hosting.md) | only its tags `latest`, `<major>`, `<major>.<minor>` and the full version, as [Self-hosting](../self-hosting.md#start-the-published-image) describes them today |

## What may change in a minor version

New things come in minor versions: commands, options, inputs, outputs, functions, kinds of diagram and fields in JSON output. A program that reads such output should pass over a field it does not know.

These may change too, also in a patch version when it fixes a mistake:

- **The look and the layout of pictures.** An element without a position may be placed elsewhere, and the text of an export may differ. Write and [check committed exports](command-line.md#check-committed-exports) with the same version.
- **The texts of messages**, in the command, the editor and the viewer. Go by exit codes and rule codes, not by the words.
- **New findings of `lint`.** A file without findings may get one, also an error, from a new rule. A CI job that must not change by itself should [name the version](command-line.md#in-github-actions) it uses.
- **The fields of the TypeScript types**: a minor version may add fields to them.
- **The contents of a layout**, what the `layout…` functions return: its fields and what is in them.
- **The editor**: its windows, menus and names of commands.
- **Everything that is not documented**, such as files inside the package, the HTML inside the viewer or an export that no page describes.
- **The [container image](../self-hosting.md)**, beyond its [tags](#what-stays-in-1x): neither what is inside it nor how it serves the app is promised.

## The oldest platforms

A minor version may raise the oldest Node.js, Angular or VS Code that Cartouche runs with, once its makers no longer fix the old one. The notes of that release name it. Today the oldest are:

| Platform | Oldest | Needed by |
| :-- | :-- | :-- |
| Node.js | 22.17 | the [command](command-line.md) and the package |
| Angular | 22 | the [viewer for Angular](../../packages/cartouche/README.md#angular) |
| VS Code | 1.100 | the [extension](vscode.md) |

## Which versions get fixes

Only the newest release gets fixes, also for security: a fix comes in a new release, and no earlier version is patched. Within 1.x an update keeps what this page lists, so update to get a fix. Report a vulnerability [privately](https://github.com/GravionLabs/cartouche/security/advisories/new).
