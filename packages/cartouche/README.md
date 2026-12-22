# @gravionlabs/cartouche

UML class and sequence diagrams in YAML.

```sh
cartouche lint [--format text|json] <files or globs>
```

Prints the findings with file and line. Exit codes: `0` no errors, `1` errors, `2` wrong use.

```sh
cartouche export <file> --to svg|png|mermaid|md [--out <path>] [--theme light|dark] [--force]
```

Writes one diagram to `--out`, without it to standard output. An existing file is replaced only with `--force`. Exit
codes: `0` written, `1` unreadable diagram or failed drawing, `2` wrong use.

- `svg` and `png` draw the picture; `--theme` chooses its colors, `light` when not set.
- `png` needs no browser and has twice the size of the SVG. It is drawn with the font Inter that comes with the
  package (OFL-1.1), never with fonts of the system, so it is the same everywhere. A character that Inter lacks, such
  as a Chinese one, is missing in the picture. The longest side is at most 16384 px; a larger diagram is reduced,
  which the command reports on standard error.
- `md` is a page that shows the picture as `<name>.svg` next to it, `<name>` being that of `--out`, else of the input.
  Export the SVG under that name.

The package also exports the functions behind the command, among them `openDocument`, `kindRegistry` and `lintDocument`.
