# Performance budgets

How fast the core functions of Cartouche must stay on large diagrams, and how that is checked. A change that makes one of them much slower fails the gate.

## Core functions

`pnpm perf` runs every `*.perf.ts` file; it is the last step of `scripts/verify.sh`, so CI runs it too. `pnpm test` does not run them. A new benchmark goes into a `*.perf.ts` file of a package that has the script `perf`.

`parse`, `serialize`, `validate`, `layout` and `svg` of `classDiagramKind` and `sequenceDiagramKind` are measured at 50, 200 and 500 classes or messages, the Mermaid and Markdown exporters at 500. The diagrams come from `packages/uml/src/testing/large.ts`, the same on every run:

- **Class diagrams:** packages of ten classes, 7 members per class (4 attributes, 3 methods), 1.3 relations per class of all six kinds between random classes, no positions.
- **Sequence diagrams:** 12 participants, calls with their replies, `alt`, `loop`, `opt` and `par` fragments nested three deep, a note after every tenth message.

Each measurement is the median of 5 runs after 2 warm-up runs and prints one `perf:` line with its number. Above its budget it fails; above 70 % of it it passes with a warning (`::warning`, shown on the CI run).

## Rules

- A budget is three times the highest median seen on CI or a developer machine, rounded up to 10 ms, and at least 50 ms.
- **A budget is never raised only to make a check pass.** A function that got slower is made faster again. A budget changes when what is measured changes on purpose (a generator, a function that now does more); the pull request says why and gives the new numbers.

## Budgets

Milliseconds, set on 2026-12-22. "Seen" is the highest median of the runs on a developer machine (12 cores, with a load average of 20 to 50 from other work) and on CI (`ubuntu-24.04`); the budget is in bold.

### Class diagrams

| Function | 50: seen / budget | 200: seen / budget | 500: seen / budget |
| :-- | --: | --: | --: |
| parse | 93 / **280** | 209 / **630** | 467 / **1410** |
| serialize | 8.3 / **50** | 31 / **100** | 138 / **420** |
| validate | 0.1 / **50** | 0.1 / **50** | 0.3 / **50** |
| layout | 15 / **50** | 106 / **320** | 1069 / **3210** |
| svg | 40 / **120** | 148 / **450** | 1593 / **4780** |
| Mermaid | – | – | 14 / **50** |
| Markdown | – | – | 3.1 / **50** |

### Sequence diagrams

| Function | 50: seen / budget | 200: seen / budget | 500: seen / budget |
| :-- | --: | --: | --: |
| parse | 14 / **50** | 83 / **250** | 135 / **410** |
| serialize | 7 / **50** | 6.7 / **50** | 31 / **100** |
| validate | 0.3 / **50** | 0.3 / **50** | 1 / **50** |
| layout | 0.4 / **50** | 5.9 / **50** | 2.1 / **50** |
| svg | 1.1 / **50** | 1.8 / **50** | 3.3 / **50** |
| Mermaid | – | – | 1 / **50** |
| Markdown | – | – | 0.7 / **50** |
