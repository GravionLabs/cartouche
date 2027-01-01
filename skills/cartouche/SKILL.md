---
name: cartouche
description: Write, check, compare and export diagrams kept as YAML files with the cartouche command (UML, entity-relationship, C4, data flow, mind map, flowchart). Use to draw, change, lint or export one.
license: MIT OR Apache-2.0
---

# Cartouche: diagrams in YAML

Cartouche keeps a diagram as a small YAML file next to the code it describes, one diagram per file. The `cartouche` command checks, draws, compares and converts them. The paths to `references/` are relative to the folder of this skill.

## Before you start

Run `cartouche --help`: it lists every command with its options and exit codes, and this skill does not repeat them. <https://github.com/GravionLabs/cartouche/blob/main/docs/guide/command-line.md> says more about each.

If the command is missing, ask the user before you install it. It comes from the latest release and needs Node 22.17 or later:

```sh
npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
```

Inside a clone of the Cartouche repository, `node packages/cartouche/dist/cli.js` works without installing.

## Kinds

Before you write or change a diagram, read the reference of its kind, and only that one: it has the fields, what connects to what, and an example.

| Diagram | `kind` | File | Reference |
| :-- | :-- | :-- | :-- |
| class | `class-diagram` | `<name>.uml.yaml` | `references/class-diagram.md` |
| sequence | `sequence-diagram` | `<name>.uml.yaml` | `references/sequence-diagram.md` |
| state | `state-diagram` | `<name>.uml.yaml` | `references/state-diagram.md` |
| activity | `activity-diagram` | `<name>.uml.yaml` | `references/activity-diagram.md` |
| component | `component-diagram` | `<name>.uml.yaml` | `references/component-diagram.md` |
| use case | `use-case-diagram` | `<name>.uml.yaml` | `references/use-case-diagram.md` |
| deployment | `deployment-diagram` | `<name>.uml.yaml` | `references/deployment-diagram.md` |
| entity-relationship | `er-diagram` | `<name>.er.yaml` | `references/er-diagram.md` |
| C4 context or container | `c4-diagram` | `<name>.c4.yaml` | `references/c4-diagram.md` |
| mind map | `mindmap` | `<name>.mindmap.yaml` | `references/mindmap.md` |
| flowchart | `flowchart` | `<name>.flow.yaml` | `references/flowchart.md` |
| data flow with trust boundaries (for a threat model) | `data-flow-diagram` | `<name>.dfd.yaml` | `references/data-flow-diagram.md` |

If the source is C# code, Mermaid, PlantUML, SQL, DBML or a Docker Compose file, or the user wants JSON, read `references/convert-and-import.md`: the command writes the diagram. What it leaves out is named on standard error: tell the user, then lint the result. For code in other languages, or for more than the types, read the code and write the diagram from it.

## The loop

Do all four steps every time you write or change a diagram.

1. **Write** the YAML file.
2. **Check** it: `cartouche lint docs/order.uml.yaml`. It prints one finding per line, `file:line:column: severity code: message`, and nothing when all is well.
3. **Fix** what it reports and lint again, until there is no error. Fix warnings too, or tell the user why one stays. A finding with the code `format` says that the file cannot be read as a diagram; the other checks have not run yet, so fix it and lint again. Read <https://github.com/GravionLabs/cartouche/blob/main/docs/guide/lint-rules.md> before you explain a finding.
4. **Export** it: `cartouche export docs/order.uml.yaml --to svg --out docs/order.svg`. Export does not validate: lint first.

What `--help` does not say:

- Do not use `--force` without asking on a file that you did not export yourself, or to `import` over a diagram that was changed by hand.
- `--to md` writes a page that shows the picture as `<name>.svg` next to it, `<name>` being that of `--out`: export the SVG under that name too.
- To look at a diagram yourself (if you can read images), export a PNG and open it.
- Mermaid and PlantUML text have no positions; most of what else they cannot show is written as a comment.
- Use `cartouche diff <old> <new>` to tell the user what you changed, or to review a change: `git show main:docs/order.uml.yaml | cartouche diff - docs/order.uml.yaml`. Elements are matched by their ids, so keep the ids when you change a diagram.

## Rules for all kinds

- `kind`, `version: 1` and `name` are required. An unknown field is an error.
- Ids are unique in the whole file. References (`from`, `to`, `package`, `parent`, `on`, `after`) name ids, not names.
- Quote values that YAML would read as something else: the visibilities `"-"`, `"#"` and `"~"`, a multiplicity that is a number (`"1"`), names such as `"On"` and `"Off"`, and any text with `: ` in it.
- Leave out `position`, `size` and `bends` unless the user asks for a certain place or way of a line: the layout is computed. Keep the ones a file already has: they may be placed by hand in the editor.
- A `color` is `red`, `orange`, `amber`, `green`, `teal`, `blue`, `purple`, `pink` or `#rrggbb`.
- The Cartouche editor keeps no comment of a file it saves, except a `# yaml-language-server: $schema=…` first line. Put text that must stay into `description` or `notes`.

## Notes and frames

Every kind has the optional list `annotations`, always last: notes and colored frames that explain the diagram and mean nothing for the model. The reference of the kind says which elements they may name.

- A note has `id`, `type: note` and `text`, and may have `to` (the id of the element it has a line to; without it the note is free) and `color`. In sequence diagrams and mind maps a note needs `to` and has no `position`.
- A frame has `id`, `type: frame` and `around` (at least one id), and may have `name` and `color`.
- Use a frame to point something out; use a package, system, boundary or group when the elements belong together in the model.
- When you delete or rename an element, fix `to` and `around` too.
- The `notes` of a class and of a sequence diagram are something else: text of the class, or a step of the sequence.
- For an example with a free note, a note to an element and two frames, read `references/notes-and-frames.md`.
