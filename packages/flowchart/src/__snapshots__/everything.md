# Every \[feature\]

What the writers
know.

![Every \[feature\]: 10 nodes and 14 lines in 3 groups.](everything.svg)

## Nodes

| Text | Shape | Group |
| :-- | :-- | :-- |
| process | process |  |
| decision | decision |  |
| terminator | terminator |  |
| input-output | input-output |  |
| database | database |  |
| subprocess | subprocess |  |
| circle | circle |  |
| outer | group |  |
| inner | group | outer |
| deep "step" | process | inner |
| empty | group |  |
| astray | process | process (no group) |
| lost | process | gone (unknown) |

## Lines

| From | To | Text | Style | Arrow |
| :-- | :-- | :-- | :-- | :-- |
| process | decision | solid end | solid | end |
| process | decision | solid both | solid | both |
| process | decision | solid none | solid | none |
| process | decision | dotted end | dotted | end |
| process | decision | dotted both | dotted | both |
| process | decision | dotted none | dotted | none |
| process | decision | thick end | thick | end |
| process | decision | thick both | thick | both |
| process | decision | thick none | thick | none |
| circle | outer |  | solid | end |
| outer | deep "step" | in | solid | end |
| outer | outer |  | solid | end |
| empty | empty |  | solid | end |
| circle | gone (unknown) | away | solid | end |
