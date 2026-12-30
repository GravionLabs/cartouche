# ADR 0993: Class diagrams from source code

- Status: Accepted
- Date: 2026-12-30
- Issues: #993, #427, #428
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md)

## Context

Cartouche shall draw a class diagram from existing source code in C#, TypeScript, Python, Go and Rust: on the command line, in VS Code and in the web app ([Epic #427](https://github.com/GravionLabs/cartouche/issues/427)). The code never leaves the machine, is never run and needs no installed compiler. C# comes first ([Feature #428](https://github.com/GravionLabs/cartouche/issues/428)).

[ADR 0007 of Ariadne](https://github.com/GravionLabs/ariadne/blob/main/docs/adr/0007-csharp-import.md) is the model: tree-sitter as WebAssembly, the same in Node, VS Code and the browser, reading syntax only. Its importer reads one framework and gives state machines, so its way of working is taken over, not its code as a whole. What is copied is copied and not shared, as [ADR 0019](0019-copies-from-ariadne-stay.md) decides; this holds for the loader of the parser too.

[ADR 0003](0003-diagram-kind-and-host.md) already lets a kind have importers that take several files, are asynchronous and return notes.

## Decision

The owner decided on 2026-12-25 and 2026-12-30:

1. Reading code gets **a package of its own**, `packages/code`.
2. **One call gives one diagram.** Namespaces and modules become packages.
3. The command is **`cartouche import <files or folders>`**, beside `convert`.
4. A member whose type is in the diagram is **always an association**, and then it is not an attribute as well.
5. The import **stops above 200 types** unless the user raises the limit.
6. A large project stays readable by choosing files or folders, public types and members only, or no members.

Further, settled with these:

### Package and imports

7. `packages/code` (`@gravionlabs/cartouche-code`) is private. It has **no framework, no DOM and no Node API**.
8. It may import `format` and `uml`. `cartouche`, `editor` below `src/kinds/` and `apps/vscode` may import it. `uml`, `viewer` and every other package and app may not. In `apps/vscode` the extension host reads the code; the webview never loads the parser.

### Parts

9. **A reader per language** gives a **code model** without a language: types, members, bases, references and their place in the source. A reader makes no relation and no diagram. A further language is one more reader.
10. **One shared step** makes the `ClassDiagram` from the code model: which types are drawn, packages, relations and ids. It merges the parts of a type, such as a partial class.
11. The parser is `web-tree-sitter` with the grammar of the language. **The program that uses the package passes in how the WebAssembly is loaded**, and how a folder is listed. The WebAssembly is loaded only when a file is read.

### The diagram

12. A namespace with types is **one package named with its full name**, not nested in others. A type outside of a namespace is in no package.
13. **Types outside of the given files are not drawn**; where a member names one, it stays the text of the type.
14. **Composition and aggregation are never guessed**: the syntax does not tell who owns what. A base gives an inheritance or a realization, a field or property an association, and a type only used by a method a dependency, when asked for.
15. The same code gives the same file, byte by byte, in any order of the files.

### Ids

16. Ids follow from the names in the code, so that adding a type changes no other id:

    | Element | Id | Example |
    | :-- | :-- | :-- |
    | type | its qualified name, with `~<n>` for `n` type parameters and `+` before a nested type | `Shop.Page~1`, `Shop.Order+Line` |
    | package | `namespace:<name>` | `namespace:Shop` |
    | relation | `<from>/<kind>/<to>`, with `/<member>` for an association | `Shop.Order/association/Shop.Order+Line/Lines` |

### Warnings and limits

17. **Nothing is left out silently.** What is not read, or not drawn as the code says it, is a warning with file and line, and the rest is read. Broken code never crashes the import. A warning is, among others:
    - a syntax error;
    - a file above the size limit;
    - a construct that the diagram has no place for, such as a delegate, an operator or an indexer;
    - a second type with the same qualified name that is not a part of the first;
    - a name that fits several types, which gives no relation;
    - a base outside of the given files;
    - a base class that would close a circle, which gives no relation;
    - the end of a walk through folders at the limit of files.
18. The limits:

    | Limit | Value | Above it |
    | :-- | :-- | :-- |
    | files | 2,000 | the walk stops with a warning |
    | size of a file | 2 MB | the file is left out with a warning |
    | types | 200, unless the user raises it (`--max-types`) | an error that says how many there are; no diagram |

## Amendment to ADR 0001

One package joins the workspace, `private`:

```
packages/
  code/   @gravionlabs/cartouche-code: class diagrams from source code; no framework
```

| From | May import |
| :-- | :-- |
| `code` | `format`, `uml` |

`cartouche`, `editor` below `src/kinds/` and `apps/vscode` may import `code`; every other package and app may not. Published is still only `@gravionlabs/cartouche`.

## Consequences

- The five languages share the rules of the diagram, and `uml` stays free of a parser.
- No server and no compiler: the same import runs on the command line, in VS Code and in the browser.
- Only syntax is read. What needs types to resolve, or lies in other assemblies, is missing from the diagram; the warnings and the guide say so.
- The programs that read code ship the WebAssembly of runtime and grammar, several megabytes unpacked.
- To compile WebAssembly, the content security policies of the web app's container and of the desktop app have to allow it.
- Renaming a type or a namespace changes its ids, and those of its relations.

## Alternatives

- **Roslyn.** It understands the semantics of C#, but needs .NET: a backend for the web app, or an installed SDK beside the command and the extension. It reads only .NET, so the other languages would each need their own tool. Ariadne discarded it as an addition too.
- **A language server.** It resolves names and types, but has to be installed and run for each language, often with the project restored or built, which can run code of the project. None runs in the browser.
- **The readers inside `packages/uml`.** No new package, but everyone who uses the class diagram, the viewer among them, would get a parser and its readers, and `uml` would hold what only the import needs.
