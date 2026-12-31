# C4 diagrams

A software system at the context level (who uses it, which systems it talks to) or the container level (the applications and data stores it consists of). Lists: `elements`, `relations` and `annotations`. There is no field for the level and no component level; use a component diagram for that.

- An element has `id` and `name`, and may have `type`, `description`, `color`, `parent` and `external`.
- `type` is `system` (the default, leave it out), `person`, `container` or `boundary` (a frame around others).
- `external: true` marks what lies outside of what is described.
- Only a container may have `technology` and `shape`: `application` (the default, leave it out), `database` or `queue`.
- An element inside another names its boundary in `parent`; the list is flat. Only a boundary can be a parent.
- A relation has `id`, `from`, `to`, and may have `text` (what happens) and `technology` (how). Give each a `text`.
- In `annotations`, `to` and `around` name elements or relations.

```yaml
kind: c4-diagram
version: 1
name: Shop containers
elements:
  - id: customer
    type: person
    name: Customer
    external: true
  - id: shop
    type: boundary
    name: Shop
  - id: web
    type: container
    name: Web app
    technology: Angular
    parent: shop
  - id: database
    type: container
    name: Database
    technology: PostgreSQL
    shape: database
    parent: shop
relations:
  - id: orders
    from: customer
    to: web
    text: Orders goods
    technology: HTTPS
  - id: stores
    from: web
    to: database
    text: Reads and writes orders
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: orders
  - id: first-release
    type: frame
    name: First release
    around:
      - web
      - database
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/c4-diagram-format.md>
