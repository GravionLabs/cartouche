# ADR 0007: The layered layout is our own, rewritten from dagre

- Status: Accepted (by the owner on 2026-12-26)
- Date: 2026-12-22
- Issues: #144
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md)

## Context

Layout of a class diagram of 500 classes took about a second ([#144](https://github.com/GravionLabs/cartouche/issues/144)), and the editor and the exports run it. A profile showed that nearly all of it was one run of `@dagrejs/dagre` 3.1.5, on the graph of the 50 packages with 615 edges between them. Its time is spread over ordering and positioning, which keep the graph, with its many dummy nodes, in objects keyed by strings.

The layout has to stay the same: a diagram without positions must not move because the program was updated. So dagre could not be given less to do, and its options offer no way to replace the positioning. Faster lookups inside it, tried on a copy, gave about 1.7 times; the issue asked for three.

## Decision

1. `layoutGraph` of `packages/format/` lays out with `layered/`, a rewrite of the steps of dagre that our graphs need, on arrays of numbers. It places exactly what dagre placed.
2. It covers only what `layoutGraph` offers: no nodes inside nodes, edges of weight 1, the network simplex ranker, center labels.
3. `@dagrejs/dagre` is a development dependency only: `layered.spec.ts` compares the two on random graphs. The published package no longer depends on it.
4. It stays under dagre's MIT license; the notice is in `layered/index.ts`.

## Consequences

- Layout of 500 classes takes about a tenth of the time ([budgets](../specs/performance-budgets.md)).
- Improvements of dagre no longer arrive by an update; taking one means porting it. An update of the development dependency that places differently fails the comparison, and then either `layered/` follows or the comparison is dropped, on purpose.
- A layout feature that dagre has and `layered/` lacks, such as nested groups, has to be written.

## Alternatives

- **A pnpm patch of dagre:** it reaches this repository but not those who install the published package, unless dagre were bundled into it, and a patch of built files cannot be reviewed.
- **A copy of dagre's sources with changes:** several thousand lines for general graphs, and still the string-keyed graph underneath.

## Note of 2026-12-23: nodes inside nodes ([#290](https://github.com/GravionLabs/cartouche/issues/290))

State diagrams need states inside states. `layoutGraph` now takes a parent per node, with the room for its heading and padding. It does this around `layered/`, which still knows no nodes inside nodes (decision 2 holds for it): the nodes of one parent are a graph of their own, placed from the inside to the outside, and a parent is then one node of the graph around it, as large as its content needs. An edge that crosses a border counts for the outermost nodes it joins that share a parent.

A graph without any parent goes the same way as before and is placed as before. With parents, dagre is no longer what the result is compared with: property tests in `layout.spec.ts` check containment and overlap. The nodes inside one parent are ordered without looking at the edges that leave it, so such edges may cross more than with a layout of the whole graph at once, as dagre's compound layout does it. That is accepted for its simplicity; the lines between nodes are a matter of their own.
