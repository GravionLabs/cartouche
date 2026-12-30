# ADR 1011: Bends of lines

- Status: Proposed
- Date: 2026-12-30
- Issues: #1011, #576
- Amends: [ADR 0002](0002-uml-document-format.md), under the rule of [ADR 0014](0014-changes-of-version-1-until-1-0.md)

## Context

ADR 0002 gives elements a position and nothing else. A line has no points of its own: its route is computed by the router, at right angles, from its two ends. A user who wants a line to pass a certain way around a block cannot say so, and the file cannot keep it. The owner decided that a hand-placed bend is kept in the file, as absolute points that stay where they are when one end moves and move along when both ends move.

## Decision

### The field

1. A line has an optional field `bends`: a list of `{ x, y }` with whole numbers, the same as positions (ADR 0002, rule 7).
2. The coordinates are absolute, in the diagram, not relative to an end.
3. The list is in the order from `from` to `to`. The two ends are not in it.
4. An empty list is not written. A line without bends has no `bends` key.

```yaml
lines:
  - id: order-to-payment
    from: order
    to: payment
    bends:
      - { x: 420, y: 180 }
      - { x: 420, y: 340 }
```

### The drawing

5. The line stays at right angles. It goes through every bend in order.
6. The pieces between the ends and the first bend, between two bends and between the last bend and the other end are routed as they are today.
7. A file without `bends` is drawn as before, byte for byte in the same route.

### The changes

8. **One end moves:** the bends stay where they are. Only the piece at that end is routed again.
9. **Both ends move together:** the bends move with them, by the same offset as the ends.
10. **An end is put on another element:** the bends are dropped, because they were placed for the old route.
11. **"Lay out anew"** removes the bends of every line of the diagram.
12. **A line from an element to itself** has no bends. Its route is the one of the router and the field is not written for it.

### Scope

13. The rules hold for every kind with free lines, that is every line whose route is not fixed by the layout. A kind whose lines are fixed does not get the field.
14. Version 1 stays. Under ADR 0014, rule 1, a new optional field does not raise `version`; a file without it means what it meant before.

## Consequences

- A file with bends is refused by an earlier release, which names the field `bends` (ADR 0014, rule 3). It is never dropped silently.
- A file that is not changed by hand keeps the same bytes when it is saved again: an empty list is not written (ADR 0002, rule 9).
- Bends that were placed for an old route may sit oddly after a change of an end. Dropping them on a move to another element and "Lay out anew" are the way back.

## Alternatives

- **Offsets from the automatic route.** The bends would be relative to a route the router computes. Any change of the router, or of the size of an element, would move every bend in the file. The file would show a number that means nothing without the router.
- **Waypoints of f-flow**, the `waypoints` of `f-connection-waypoints` in `@foblex/flow` 19.5.0, which the canvas already uses (`packages/editor/src/canvas/canvas.html`). Its input is a plain list of points, the same data as `bends`. It is not taken: the route of a line is computed in `packages/drawing`, so that the canvas, SVG, PNG and the viewer draw the same line. The waypoints of f-flow exist only in the editor, so the other outputs would not show the bends.
- **Bends in the element or in a separate list of the diagram.** They belong to the line, and a line that is removed takes its bends with it.
