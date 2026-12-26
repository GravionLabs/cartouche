# ADR 0005: An embeddable viewer, and JSON as a second form for exchange

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-22
- Issues: #113, #111, #1
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md), [ADR 0003](0003-diagram-kind-and-host.md)

## Context

Other web apps and pages want to show a diagram read-only, also one that comes from a REST API ([Feature #111](https://github.com/GravionLabs/cartouche/issues/111)). [Epic #1](https://github.com/GravionLabs/cartouche/issues/1) names three shells and no viewer, ADR 0003 leaves open whether there is one, and ADR 0002 knows only YAML, which every producer of a diagram would need a library for.

[Ariadne](https://github.com/GravionLabs/ariadne) has decided both for sagas, in its ADR 0017 (viewer) and ADR 0028 (JSON), read at commit `58d8016`. They are the models here.

A published package is hard to withdraw, so what `@gravionlabs/cartouche` offers is decided before code exists.

## Decision

The owner decided on 2026-12-22:

1. Cartouche offers an embeddable viewer, **after 1.0**.
2. It is a **custom element with an Angular wrapper**.
3. Both are part of `@gravionlabs/cartouche`, as the entries `/viewer` and `/viewer/angular`. **No second package** is published.
4. **JSON is a second form for exchange only**, after 1.0. Files that people keep stay YAML.

Version 1.0 does not change. The other rules below say how the four are carried out.

### The viewer

- It shows one diagram of any registered kind, read-only, and needs no part of the editor: no f-flow, store, Helix or file dialogs, and no contract of the shell.
- It reads with `openDocument` and draws with `DiagramKind.svg`; what it adds on top, such as selection or zoom, uses `layout`. So it looks like the exports, and there is no second renderer.
- The element has no framework dependency. It draws in a shadow root and prefixes the ids of its SVG (`SvgOptions.idPrefix`), so that several elements share a page.
- The wrapper only hands inputs and events to the element.
- The source is a private package, `packages/viewer`, with the wrapper below `src/angular/`. It is bundled into the published package as `format` and `uml` are.
- The name of the element, its attributes and events, how it loads from a URL and how a sequence diagram is stepped through are decided with the issues of Feature #111.

### Angular stays optional

Who uses the functions, the command or the element must not get Angular:

- Only `/viewer/angular` imports Angular, in its code and in its type declarations. `.`, `/viewer` and the command do not, and lint checks the sources.
- `@angular/core`, and whatever else of Angular the wrapper imports, is a `peerDependency` marked `optional` in `peerDependenciesMeta`, never a `dependency`. A peer that is not marked optional is installed by npm and pnpm on its own.
- The wrapper is compiled in Angular's partial mode, so that the build of the app that uses it links it. The README names the supported major versions.
- A test installs the packed package into an empty project, checks that no Angular arrived, imports `.` and `/viewer` without a DOM and runs the command. It also loads and type-checks `/viewer/angular` in a project that has Angular.

### JSON

- **For exchange only.** APIs, the viewer and tools may pass a diagram as JSON. A diagram that is kept, in a repository or on a disk, is a `*.uml.yaml` file.
- **Same model, same version.** A JSON document has the same keys and the same checks as the YAML one, and the same `version` of its kind. There is no field of its own and no second version number.
- **One reader.** JSON is read as YAML 1.2, which contains it, with the same limits (ADR 0002, rules 12 to 14). The content decides, as for any file.
- **File name.** A tool that writes a JSON copy names it `*.uml.json`. It is a copy, not the stored diagram, and no tool replaces a YAML file by it.
- **Fixed form of writing.** UTF-8 without byte order mark, two spaces of indentation, one line break (`\n`) after each line and at the end; keys and elements in the order of the YAML writer, so `kind` first, then `version`; unset and empty optional fields left out; no `$schema`; strings escaped as `JSON.stringify` does. The same model gives the same bytes.
- **The editor opens JSON and always saves YAML.** Saving never writes JSON, and never writes YAML into a file named `*.json`: after opening such a file, saving asks for a place and suggests `<name>.uml.yaml`, and the JSON file stays as it was.
- Each kind offers the JSON copy as an `Exporter`, so the command and the export menu get it without a new contract.
- The VS Code extension keeps editing `*.uml.yaml` only.

## Consequences

- A producer of diagrams needs no YAML library, and other apps can show a diagram without the editor.
- One package to install and one version, but a user of the viewer alone also installs what only the command needs, such as `resvg-wasm`, although the viewer's bundle does not contain it.
- The entries, the element and the wrapper become a public interface; a change that breaks them needs a major version.
- The package gets browser code next to Node code: the viewer's entries are built for the browser, import nothing of Node, can be imported without a DOM (server rendering) and are listed in `sideEffects` where they register the element.
- The wrapper needs `ngc` in the build of the package and follows Angular's major versions.
- JSON has no comments, so comments of a YAML source are lost in a copy.
- Both forms need tests: the JSON writer round trip, and the reader with JSON input.

## Alternatives

- **No viewer.** Pages can embed an exported SVG. That needs an export for every change, cannot show what an API returns, and cannot step through a sequence.
- **A viewer in 1.0.** It would delay the editor, which the Epic is about.
- **A package of its own** (`@gravionlabs/cartouche-viewer`). Smaller installs, and Angular stays away without care, but a second public name with its own releases, which is hard to withdraw.
- **Only an Angular component**, such as a read-only f-flow canvas of the editor. It ties every user to Angular and f-flow, brings editing code with it and needs a refactoring of the editor.
- **Only the element.** Angular apps can use it, with more code of their own for inputs, events and `HttpClient`.
- **The read-only editor in an iframe.** A whole app per diagram, hard to theme, and the page cannot react to a selection without a protocol of its own.
- **No JSON.** Every producer writes YAML.
- **JSON as a full file format**, saved by the editor. Two forms in repositories, and a file could change its form by accident.
- **A JSON-only reader in the viewer.** It makes the bundle smaller (Ariadne measured 44% compressed), but the viewer could not read the files that lie in repositories. A second entry can come when an embedder asks.
