# Performance budgets

How fast the core functions of Cartouche must stay on large diagrams, and how that is checked. A change that makes one of them much slower fails the gate.

## Core functions

`pnpm perf` runs every `*.perf.ts` file; it is the last step of `scripts/verify.sh` and its part `budgets`, so CI runs it too, in a job of its own, for a pull request into `release/next` only for the packages the change reaches. `pnpm test` does not run them. A new benchmark goes into a `*.perf.ts` file of a package that has the script `perf`. These are `packages/format`, `packages/uml`, `packages/er`, `packages/c4`, `packages/mindmap`, `packages/flowchart`, `packages/dfd`, `packages/code` and `packages/editor`. The last one runs its benchmarks with the Angular builder (the target `perf` of its `angular.json`), one file after the other like the others.

`parse`, `serialize`, `validate`, `layout` and `svg` of `classDiagramKind` and `sequenceDiagramKind` are measured at 50, 200 and 500 classes or messages, the Mermaid, PlantUML and Markdown exporters at 500. `parse`, `serialize`, `validate`, `layout`, `svg` and the Mermaid, PlantUML and Markdown exporters of `erDiagramKind` are measured at 200 entities. `parse`, `serialize`, `validate`, `layout`, `svg` and the Mermaid, PlantUML and Markdown exporters of `stateDiagramKind` are measured at 200 states. The same functions are measured of `activityDiagramKind` at 200 nodes and of `componentDiagramKind` and `useCaseDiagramKind` at 200 elements; `parse`, `serialize`, `layout` and `svg` of `deploymentDiagramKind` and `c4DiagramKind` at 200 elements, and the PlantUML exporters of both too. `parse`, `serialize`, `layout`, `svg` and the PlantUML exporter of `mindMapKind` are measured at 500 nodes. `parse`, `serialize`, `validate`, `layout`, `svg` and the Mermaid, PlantUML, Markdown and JSON exporters of `flowchartKind` are measured at 200 nodes, `parse`, `serialize`, `layout` and `svg` of `dataFlowDiagramKind` at 200 elements. The diagrams come from `packages/uml/src/testing/large.ts`, `packages/er/src/testing/large.ts`, `packages/c4/src/testing/large.ts`, `packages/mindmap/src/testing/large.ts`, `packages/flowchart/src/testing/large.ts` and `packages/dfd/src/testing/large.ts`, the same on every run:

- **Class diagrams:** packages of ten classes, 7 members per class (4 attributes, 3 methods), 1.3 relations per class of all six kinds between random classes, no positions. `parse`, `serialize`, `layout` and `svg` are also measured at 500 with the packages in others, three levels deep.
- **Sequence diagrams:** 12 participants, calls with their replies, `alt`, `loop`, `opt` and `par` fragments nested three deep, a note after every tenth message.
- **Entity-relationship diagrams:** 6 attributes per entity, 1.3 relationships per entity between random entities, one in 20 of them also to itself, every other relationship with a label, no positions.
- **State diagrams:** every 20th state holds the next nine, of which the first holds three of the others, a third of the states have two activities, 1.3 transitions per state between any two states, one in 20 of them to itself, every other one with a trigger and a guard, no positions.
- **Activity diagrams:** blocks of ten nodes with actions, a decision with guards and two paths between two bars, 1.2 flows per node, every third block leads back to its start, no positions. All eight functions are also measured with the nodes in 5 lanes.
- **Component diagrams:** blocks of ten elements with a package of six components, of which the first holds two of the others, and three interfaces beside it, 1.3 relations per element of all three kinds, every other one with a label, no positions.
- **Deployment diagrams:** blocks of ten elements with a node that holds two nodes, with four and two artifacts in them, and a node beside it, 1.3 relations per element, half of them communication paths between nodes and half dependencies between artifacts, every other one with a label, no positions.
- **Use case diagrams:** blocks of ten elements with a system of six use cases, a use case outside of it and two actors, 1.3 relations per element, two of three of them associations of an actor with a use case, the others between use cases, every fourth with a label, no positions.
- **C4 diagrams:** blocks of ten elements with a boundary of six containers (applications, a database and a queue), two systems, one of them external, and a person, 1.3 relations per element between random elements, every other one with a text and a technology, no positions.
- **Mind maps:** eight branches below the root, then five below each node, filled level by level, every fifth text long enough to be broken into lines and every seventh of two lines.
- **Flowcharts:** blocks of ten nodes with a group of six and three nodes outside, of all shapes, 1.3 lines per node to a node close by, some of them back, every other one with a text, no positions.
- **Data flow diagrams:** blocks of ten elements with a trust boundary of two processes, a store and an inner boundary of the same, and an external entity and a process outside, 1.3 flows per element between random elements that are no boundaries, every other one with a text and a protocol, no positions.

Each measurement is the median of 5 runs after 2 warm-up runs and prints one `perf:` line with its number. Above its budget it fails; above 70 % of it it passes with a warning (`::warning`, shown on the CI run).

## Browser

`apps/web/e2e/large-diagram.spec.ts` opens a class diagram of 200 classes (the generator above) in the built web app in Chromium, and then drags a class. The browser tests are a step of `scripts/verify.sh` of their own, not part of `pnpm perf`. They warn and fail like the benchmarks, and the rules below hold for them.

- **Open:** from choosing the file until every class is drawn; one measurement.
- **Move:** from pressing the pointer on a class, over the drag, until the moved class is drawn; the median of 9.
- **Steps of a move:** the press, the first move of the pointer and the release, each from the action until two frames are drawn, in 9 moves of their own, so that the waiting does not add to the whole move. Each prints the median in a `perf:` line and has no budget.

This test records no Playwright trace, unlike the other browser tests: a trace takes a snapshot of the page around every action of the pointer, which with 200 cards took about two thirds of the measured move.

The budgets leave room for slow machines: the headless browser draws without a graphics card, and the highest numbers were seen with all cores busy.

## Rules

- A budget is three times the highest median seen on CI or a developer machine, rounded up to 10 ms, and at least 50 ms.
- **A budget is never raised only to make a check pass.** A function that got slower is made faster again. A budget changes when what is measured changes on purpose (a generator, a function that now does more); the pull request says why and gives the new numbers.

## Budgets

Milliseconds, set on 2026-12-22. "Seen" is the highest median of the runs on a developer machine (12 cores, with a load average of 20 to 50 from other work) and on CI (`ubuntu-24.04`); the budget is in bold. `layout` and `svg` of class diagrams were made faster later that day ([#144](https://github.com/GravionLabs/cartouche/issues/144)); their numbers are the highest of repeated runs on the developer machine (load average 9 to 20).

`parse` was made faster on 2026-12-26 ([#564](https://github.com/GravionLabs/cartouche/issues/564)). Where its budget could be lowered, its numbers are the highest of repeated runs on a developer machine (16 cores, load average 8 to 16, up to four packages measured at the same time). The `parse` rows of entity-relationship, component and deployment diagrams are the highest of 24 runs of `parse` alone (12 cores, load average 60 to 90, `packages/er`, `packages/c4`, `packages/mindmap` and `packages/uml` side by side).

The PlantUML exporters of class and sequence diagrams were added later ([#602](https://github.com/GravionLabs/cartouche/issues/602)), on a developer machine (load average 7 to 31, one run). That of state diagrams followed ([#603](https://github.com/GravionLabs/cartouche/issues/603)), on a developer machine (one run), those of component and use case diagrams ([#604](https://github.com/GravionLabs/cartouche/issues/604)), on a developer machine (16 cores, load average 8 to 11, one run), and that of entity-relationship diagrams ([#605](https://github.com/GravionLabs/cartouche/issues/605)), on a developer machine (16 cores, load average 8, one run).

### Class diagrams

| Function | 50: seen / budget | 200: seen / budget | 500: seen / budget |
| :-- | --: | --: | --: |
| parse | 64 / **200** | 167 / **510** | 182 / **550** |
| serialize | 11 / **50** | 41 / **130** | 138 / **420** |
| validate | 0.1 / **50** | 0.1 / **50** | 0.5 / **50** |
| layout | 2.9 / **50** | 16 / **50** | 102 / **310** |
| svg | 7.2 / **50** | 30 / **90** | 160 / **480** |
| Mermaid | – | – | 14 / **50** |
| PlantUML | – | – | 2.4 / **50** |
| Markdown | – | – | 5 / **50** |

With packages in packages, at 500 classes, set on 2026-12-29 ([#852](https://github.com/GravionLabs/cartouche/issues/852)) on a developer machine (load average 5 to 6, the highest of four runs, one of them beside other checks):

| Function | seen / budget |
| :-- | --: |
| parse | 218 / **660** |
| serialize | 118 / **360** |
| layout | 45 / **140** |
| svg | 109 / **330** |

### Sequence diagrams

| Function | 50: seen / budget | 200: seen / budget | 500: seen / budget |
| :-- | --: | --: | --: |
| parse | 14 / **50** | 35 / **110** | 58 / **180** |
| serialize | 7 / **50** | 8.7 / **50** | 31 / **100** |
| validate | 0.3 / **50** | 0.5 / **50** | 1 / **50** |
| layout | 0.5 / **50** | 5.9 / **50** | 2.1 / **50** |
| svg | 1.1 / **50** | 2 / **50** | 4.3 / **50** |
| Mermaid | – | – | 1.1 / **50** |
| PlantUML | – | – | 0.6 / **50** |
| Markdown | – | – | 1 / **50** |

### Entity-relationship diagrams

Set with the layout and drawing ([#213](https://github.com/GravionLabs/cartouche/issues/213)) on a developer machine (16 cores, load average 9 to 12). `validate` was added later ([#565](https://github.com/GravionLabs/cartouche/issues/565)), on a developer machine (12 cores, load average 40 to 54, the highest of four runs) and on CI (`ubuntu-24.04`, one run).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 93 / **280** |
| serialize | 30 / **90** |
| validate | 0.1 / **50** |
| layout | 11 / **50** |
| svg | 17 / **60** |
| Mermaid | 1.5 / **50** |
| PlantUML | 1.5 / **50** |
| Markdown | 1.9 / **50** |

`packages/er/src/mermaid-read.perf.ts` reads the Mermaid text of 200 and of 1600 entities with `readErDiagramMermaid` ([#595](https://github.com/GravionLabs/cartouche/issues/595)). The larger text has a budget of 90 ms (29 ms seen on a developer machine, one run), and it may take at most 24 times as long as the smaller one: linear growth gives 8 times, quadratic growth 64.

`packages/er/src/sql-read.perf.ts` reads with `readErDiagramSql` the SQL of 200 and of 1600 tables, each with a foreign key and ten rows of an `INSERT`, and one table with an `INSERT` of 10,000 and of 80,000 rows ([#1023](https://github.com/GravionLabs/cartouche/issues/1023)). It also reads a table of MySQL with one `INSERT` in a single line, as `mysqldump` writes it, of the same two sizes and with a budget of 220 ms (68 ms seen) ([#1025](https://github.com/GravionLabs/cartouche/issues/1025)). The larger texts have budgets of 180 ms (59 ms seen) and 220 ms (72 ms seen), both on a developer machine, the highest of three runs, and each may take at most 24 times as long as the smaller one.

It also reads one table with a `COPY` block of 10,000 and of 80,000 rows, and 200 and 1600 tables whose keys and unique indexes are added later ([#1024](https://github.com/GravionLabs/cartouche/issues/1024)). The larger texts have budgets of 220 ms (4 ms seen) and 180 ms (62 ms seen), one run on a developer machine, and the same bound of 24 times.

`packages/er/src/dbml-read.perf.ts` reads with `readErDiagramDbml` the DBML of 200 and of 1600 tables, each with a `TablePartial`, an inline `ref` and a `Ref` ([#1026](https://github.com/GravionLabs/cartouche/issues/1026)). The larger text has a budget of 200 ms (56 ms seen on a developer machine, the highest of three runs), and it may take at most 24 times as long as the smaller one.

`packages/mindmap/src/mermaid-read.perf.ts` reads the Mermaid text of 500 and of 4000 nodes with `readMindMapMermaid` ([#797](https://github.com/GravionLabs/cartouche/issues/797)). The larger text has a budget of 90 ms (18 ms seen on a developer machine, one run), and it may take at most 24 times as long as the smaller one.

`packages/uml/src/class/plantuml-read.perf.ts` reads the PlantUML text of 200 and of 1600 classes with `readClassDiagramPlantUml` ([#608](https://github.com/GravionLabs/cartouche/issues/608)); for every fourth class the text also has forms of hand-written text, such as `extends`, qualified names, arrows with a direction and a note of several lines ([#1003](https://github.com/GravionLabs/cartouche/issues/1003)). The larger text has a budget of 120 ms (38 ms seen on a developer machine, one run), and it may take at most 24 times as long as the smaller one.

`packages/uml/src/sequence/plantuml-read.perf.ts` reads the PlantUML text of 500 and of 4000 messages with `readSequenceDiagramPlantUml` ([#1004](https://github.com/GravionLabs/cartouche/issues/1004)). The larger text has a budget of 70 ms (23 ms seen on a developer machine, 16 cores, load average 4 to 6, the highest of six runs), and it may take at most 24 times as long as the smaller one.

### State diagrams

Set with the layout and drawing ([#292](https://github.com/GravionLabs/cartouche/issues/292)) on a developer machine (load average 5 and higher, the highest of repeated runs). `validate` and the exporters were added later ([#565](https://github.com/GravionLabs/cartouche/issues/565)), on a developer machine (12 cores, load average 40 to 54, the highest of four runs) and on CI (`ubuntu-24.04`, one run).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 40 / **120** |
| serialize | 27 / **90** |
| validate | 0.6 / **50** |
| layout | 53 / **160** |
| svg | 85 / **260** |
| Mermaid | 2.1 / **50** |
| PlantUML | 0.5 / **50** |
| Markdown | 0.9 / **50** |

### Activity diagrams

Set with the layout and drawing ([#325](https://github.com/GravionLabs/cartouche/issues/325)) on a developer machine (load average 27 to 41). `validate` and the exporters were added later ([#565](https://github.com/GravionLabs/cartouche/issues/565)), on a developer machine (12 cores, load average 40 to 54, the highest of four runs) and on CI (`ubuntu-24.04`, one run). The PlantUML exporter followed ([#630](https://github.com/GravionLabs/cartouche/issues/630)), at both sizes, on a developer machine (16 cores, load average 5 to 8, one run).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 23 / **70** |
| serialize | 5.3 / **50** |
| validate | 0.4 / **50** |
| layout | 4.9 / **50** |
| svg | 13 / **50** |
| Mermaid | 1.4 / **50** |
| PlantUML | 0.5 / **50** |
| Markdown | 1.4 / **50** |

With lanes ([#469](https://github.com/GravionLabs/cartouche/issues/469)): the same 200 nodes in 5 lanes, three in a row in the same lane and every 20th outside all. Set on a developer machine (16 cores, load average 7 to 8, the highest of repeated runs); `validate` and the exporters with those above.

| Function | 200 in 5 lanes: seen / budget |
| :-- | --: |
| parse | 30 / **90** |
| serialize | 8.3 / **50** |
| validate | 0.3 / **50** |
| layout | 14 / **50** |
| svg | 35 / **110** |
| Mermaid | 1.8 / **50** |
| PlantUML | 0.5 / **50** |
| Markdown | 1.5 / **50** |

### Component diagrams

Set with the layout and drawing ([#312](https://github.com/GravionLabs/cartouche/issues/312)) on a developer machine (16 cores, load average 8 to 13, the highest of repeated runs). `validate` and the exporters were added later ([#565](https://github.com/GravionLabs/cartouche/issues/565)), on a developer machine (12 cores, load average 40 to 54, the highest of four runs) and on CI (`ubuntu-24.04`, one run).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 32 / **100** |
| serialize | 20 / **60** |
| validate | 0.6 / **50** |
| layout | 48 / **150** |
| svg | 99 / **300** |
| Mermaid | 1.3 / **50** |
| PlantUML | 0.4 / **50** |
| Markdown | 1.5 / **50** |

### Use case diagrams

Set with the layout and drawing ([#362](https://github.com/GravionLabs/cartouche/issues/362)) on a developer machine (load average 12 to 16, the highest of repeated runs). `validate` and the exporters were added later ([#565](https://github.com/GravionLabs/cartouche/issues/565)), on a developer machine (12 cores, load average 40 to 54, the highest of four runs) and on CI (`ubuntu-24.04`, one run).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 40 / **120** |
| serialize | 6.3 / **50** |
| validate | 0.5 / **50** |
| layout | 10 / **50** |
| svg | 29 / **90** |
| Mermaid | 2 / **50** |
| PlantUML | 0.6 / **50** |
| Markdown | 2.3 / **50** |

### Deployment diagrams

Set with the layout and drawing ([#476](https://github.com/GravionLabs/cartouche/issues/476)) on a developer machine (load average 8 to 14, the highest of three runs).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 23 / **70** |
| serialize | 7.4 / **50** |
| layout | 21 / **70** |
| svg | 43 / **130** |
| PlantUML | 0.5 / **50** |

The PlantUML exporter was added later ([#794](https://github.com/GravionLabs/cartouche/issues/794)), on a developer machine (one run).

`packages/uml/src/deployment/compose-read.perf.ts` reads a Compose file of 200 and of 1600 services with `readDeploymentDiagramCompose` ([#1006](https://github.com/GravionLabs/cartouche/issues/1006)). The larger file has a budget of 450 ms (147 ms seen on a developer machine, 16 cores, load average 6 to 8, the highest of four runs), and it may take at most 24 times as long as the smaller one.

### C4 diagrams

Set with the layout and drawing ([#488](https://github.com/GravionLabs/cartouche/issues/488)) on a developer machine (load average 12 to 23, the highest of repeated runs).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 35 / **110** |
| serialize | 9.9 / **50** |
| layout | 48 / **150** |
| svg | 50 / **150** |
| PlantUML | 0.7 / **50** |

The PlantUML exporter was added later ([#795](https://github.com/GravionLabs/cartouche/issues/795)), on a developer machine (16 cores, load average 7 to 10, one run).

### Mind maps

Set with the layout and drawing ([#500](https://github.com/GravionLabs/cartouche/issues/500)) on a developer machine (load average 25 to 33, the highest of repeated runs).

| Function | 500: seen / budget |
| :-- | --: |
| parse | 19 / **60** |
| serialize | 4.7 / **50** |
| layout | 1.4 / **50** |
| svg | 3.2 / **50** |
| PlantUML | 0.1 / **50** |

The PlantUML exporter was added later ([#796](https://github.com/GravionLabs/cartouche/issues/796)), on a developer machine (12 cores, load average 3 to 6, one run).

### Flowcharts

Set with the layout and drawing ([#829](https://github.com/GravionLabs/cartouche/issues/829)) on a developer machine (16 cores, load average 5 to 9, the highest of three runs).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 19 / **60** |
| serialize | 9.7 / **50** |
| validate | 0.8 / **50** |
| layout | 30 / **90** |
| svg | 25 / **80** |

The exporters were added later ([#830](https://github.com/GravionLabs/cartouche/issues/830)), on a developer machine (one run).

| Function | 200: seen / budget |
| :-- | --: |
| Mermaid | 0.9 / **50** |
| PlantUML | 0.3 / **50** |
| Markdown | 0.4 / **50** |
| JSON | 0.4 / **50** |

`packages/flowchart/src/mermaid-read.perf.ts` reads the Mermaid text of 200 and of 1600 nodes with `readFlowchartMermaid` ([#832](https://github.com/GravionLabs/cartouche/issues/832)). The larger text has a budget of 120 ms (37 ms seen on a developer machine, one run), and it may take at most 24 times as long as the smaller one. Texts that repeat one awkward part, such as open brackets or blank lines, are measured the same way without a budget.

### Data flow diagrams

Set with the layout and drawing ([#930](https://github.com/GravionLabs/cartouche/issues/930)) on a developer machine (16 cores, load average 4 to 5, the highest of repeated runs).

| Function | 200: seen / budget |
| :-- | --: |
| parse | 22 / **70** |
| serialize | 11 / **50** |
| layout | 97 / **300** |
| svg | 90 / **270** |

### Reading C#

`importCode` of `packages/code` on C# text of 50, 200 and 500 classes, without the loading of the WebAssembly (`packages/code/src/import.perf.ts`). The text comes from `largeCSharp` (`packages/code/src/testing/large-csharp.ts`), the same on every run: namespaces of ten classes, 7 members per class (4 properties, one of them typed by another class, and 3 methods), 1.3 relations per class, 500 classes giving 649 relations. The 500 classes need `maxTypes: 500`. The 500 classes may take at most 24 times as long as the 50.

Set on 2026-12-30 on a developer machine (16 cores, load average 4 to 8, the highest of three runs).

| Function | 50 / 200 / 500 classes: seen / budget |
| :-- | --: |
| importCode | 14 / **50**, 39 / **120**, 100 / **300** |

### Layout of nodes inside nodes

`layoutGraph` of `packages/format` alone, on 200 nodes at 3 levels with 260 edges between random nodes (`src/testing/nested.ts`). Set on 2026-12-23 ([#290](https://github.com/GravionLabs/cartouche/issues/290)) on a developer machine (load average 6 to 7).

| Function | 200: seen / budget |
| :-- | --: |
| layout | 7.9 / **50** |

### Search in the editor

A key in the search field of the editor with a class diagram of 500 classes, each with a stereotype, one note, one attribute and one method, in jsdom: from typing until the count of hits is shown (`packages/editor/src/kinds/class/class-find.perf.ts`). One key is far below the smallest budget, so a timed run is a batch of keys. A first key is the first one on a model that was not searched yet, so it also collects the texts of the diagram; a further key finds them collected. Giving the document a new model, emptying the field and finding the field in the page are not timed. The 40 first keys are the median of 9 runs after 2 warm-up runs, the 200 further keys that of 15 runs after 3.

Set on 2026-12-23 ([#358](https://github.com/GravionLabs/cartouche/issues/358)) on a developer machine (16 cores, the highest of nine runs at load averages of 9 to 16).

| Batch | 500: seen / budget |
| :-- | --: |
| 40 first keys | 52 / **160** |
| 200 further keys | 24 / **80** |

### Browser

Milliseconds, set on 2026-12-26 ([#563](https://github.com/GravionLabs/cartouche/issues/563)), when the test stopped recording a trace, on a developer machine (16 cores, load average 6 to 15, the highest of repeated runs, the highest of them in a run of the whole gate). The app was not made faster by this: with the trace, the same build took 1188 ms to open and 1500 ms to move on that machine.

| Action | 200: seen / budget |
| :-- | --: |
| open | 953 / **2860** |
| move | 745 / **2240** |

The budget of the move was lowered on 2026-12-30, when class cards lost their contents while zoomed far out ([#1010](https://github.com/GravionLabs/cartouche/issues/1010), below); the number seen is the highest of 12 runs on the developer machine of that section (load average 8 to 18). That of opening is unchanged.

### Ways to make a move faster

Measured for [#704](https://github.com/GravionLabs/cartouche/issues/704), to choose what to build; none of the ways is part of the app by this. The class diagram of 200 classes above, fitted into the window (zoom about 2 %, so the text of a card is well below 1 px on the screen).

- **A:** a line whose drawn values did not change keeps its object, so its waypoints are not set again. The first move of a class changed 19 of 260 lines, the next one 4.
- **A2:** A and the input `fCache` of `<f-flow>`.
- **B:** cards without contents, at their size, while their text is below 4 px on the screen. This takes about 5,000 of the 11,000 elements of the canvas away.
- **C:** A and B together.

Milliseconds, set on 2026-12-30 on a developer machine (AMD Ryzen 7 5800H, 16 threads, load average 6 to 9) at commit `b7d2b5b1` with the throwaway code of [`d790b87a`](https://github.com/GravionLabs/cartouche/commit/d790b87a3ca80d7dc079915e41f8d88254931274). Each number is the median of 6 runs of the test, each the median of 9 moves; the builds took turns, so that load met them alike. The times come in steps of about a frame (17 ms), and a step includes the two frames waited for, so the steps do not add up to the whole move.

| Step | before | A | A2 | B | C |
| :-- | --: | --: | --: | --: | --: |
| press | 149 | 147 | 155 | 101 | 99 |
| first move of the pointer | 133 | 133 | 144 | 133 | 117 |
| release | 220 | 217 | 220 | 213 | 200 |
| whole move | 513 | 522 | 489 | 432 | 430 |
| whole move, lowest to highest of the 6 runs | 481–529 | 482–650 | 466–549 | 382–511 | 382–564 |

Worth building is a way that takes at least 10 % off the whole move:

| Way | Whole move | Worth building |
| :-- | --: | :-- |
| A | 2 % more | No |
| A2 | 5 % less | No |
| B | 16 % less | Yes, mostly by a faster press |
| C | 16 % less | Only its B: A adds nothing to it |

Opening was not compared by these runs, but its median was higher with B (849 ms) and C (924 ms) than before (777 ms), with runs from 744 to 1182 ms: whoever builds B measures it.

### What was built

B is part of the app ([#1010](https://github.com/GravionLabs/cartouche/issues/1010)): below 33 % zoom, where the 12 px text of a card is smaller than 4 px, the rows of a class card are not laid out and its head is not painted; a card with an open text field stays whole. A was not built ([#1009](https://github.com/GravionLabs/cartouche/issues/1009), closed as not planned), so what [#704](https://github.com/GravionLabs/cartouche/issues/704), #1009 and #1010 gained together is what B gained.

Milliseconds, set on 2026-12-30 on the same machine (load average 8 to 18), against the commit before (`16828122`). Each number is the median of 12 runs of the test, each the median of 9 moves; the builds took turns.

| Measured | before | with B |
| :-- | --: | --: |
| press | 169 | 132 |
| first move of the pointer | 146 | 145 |
| release | 259 | 242 |
| whole move | 590 | 474 |
| whole move, lowest to highest of the 12 runs | 466–972 | 398–745 |
| open | 1017 | 1002 |

The whole move takes 20 % less, mostly by a faster press; opening takes as long as before.
