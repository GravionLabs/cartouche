# @gravionlabs/cartouche

UML class and sequence diagrams in YAML.

```sh
cartouche lint [--format text|json] <files or globs>
```

Prints the findings with file and line. Exit codes: `0` no errors, `1` errors, `2` wrong use.

The package also exports the functions behind the command, among them `openDocument`, `kindRegistry` and `lintDocument`.
