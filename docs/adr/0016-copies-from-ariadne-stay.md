# ADR 0016: The copies from Ariadne stay

- Status: Accepted (owner, 2026-12-26)
- Date: 2026-12-26
- Issues: #509, #415
- Amends: [ADR 0001](0001-stack-workspace-and-packages.md), "Code from Ariadne"

## Context

Parts of `packages/format`, `packages/editor` and `packages/viewer` are copies of [Ariadne](https://github.com/GravionLabs/ariadne), adapted to Cartouche and marked with path and commit. [ADR 0001](0001-stack-workspace-and-packages.md) chose copying and names the price: a fix in copied code has to be made in both repositories "until Ariadne uses Cartouche's packages". Nothing decides whether or when that happens ([Epic #415](https://github.com/GravionLabs/cartouche/issues/415)).

## Decision

The owner decided on 2026-12-26:

1. **The copies stay, on purpose.** They are not a passing state. The two code bases may diverge.
2. **A fix that matters for both is carried over by hand.** Whoever fixes it in one repository opens an issue in the other one that names the file and the commit of the fix. This holds in both directions.
3. **No script compares the copies.** Copies that may diverge differ on purpose, and a comparison could not tell such a difference from a fix that is missing.
4. **The header comments that name the source of a copy stay.** They say where the code comes from and where to look when a fix is carried over. A file that is copied later gets one too, as ADR 0001 says.

## Consequences

- Each project changes its code and releases it without the other.
- A fix can be missed in the other repository: nothing but the issue carries it over.
- The longer the copies diverge, the more work it is to carry a fix over, and to share the code after all, which would need a new ADR.
- This replaces the consequence of ADR 0001 that a fix in copied code has to be made in both repositories until Ariadne uses Cartouche's packages: only a fix that matters for both is carried over, and no end of that is planned.
- [ADR 0003](0003-diagram-kind-and-host.md) stays: the contract `DiagramKind` can carry a further kind, and `testdata/saga-kind/` still tests that with Ariadne's saga core.

## Alternatives

- **Ariadne consumes published packages of Cartouche.** One code base for the shared parts, but Cartouche would have to publish and keep stable what is internal today, and the release cycles of the two projects would be tied together.
- **Sagas become a kind of Cartouche.** One editor for both, but the saga editor would have to move, a large migration, and Cartouche has no server for features such as the C# import and the live state.
