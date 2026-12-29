# Order

![Order: 5 nodes and 4 lines in 2 groups.](order.svg)

## Nodes

| Text | Shape | Group |
| :-- | :-- | :-- |
| Order received | terminator |  |
| In stock? | decision |  |
| Warehouse | group |  |
| Shelf | group | Warehouse |
| Pack the goods | process | Shelf |
| Stock | database | Warehouse |
| Reorder | subprocess |  |

## Lines

| From | To | Text | Style | Arrow |
| :-- | :-- | :-- | :-- | :-- |
| Order received | In stock? |  | solid | end |
| In stock? | Pack the goods | in stock | solid | end |
| In stock? | Reorder | sold out | solid | end |
| Pack the goods | Stock |  | dotted | both |
