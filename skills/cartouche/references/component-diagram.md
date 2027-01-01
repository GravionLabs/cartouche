# Component diagrams

The parts of a system, the interfaces between them and what depends on what. Lists: `elements`, `relations` and `annotations`. There are no ports.

- An element has `id` and `name`, and may have `type`, `stereotype`, `description`, `color` and `parent`.
- `type` is `component` (the default, leave it out), `package` or `interface`.
- A `stereotype`, without guillemets, such as `service` or `database`, is only for a component.
- An element inside another names it in `parent`; the list is flat. A package lies only in a package, never in a component, and nothing lies in an interface.
- A relation has `id`, `kind`, `from`, `to`, and may have `label`. Kinds: `provides`, `requires`, `depends-on`.
- `provides` (implements) and `requires` (uses) lead from a component to an interface. `depends-on` connects components and packages, never an interface.
- For what a component with parts offers or needs at its border, leave the interface outside and relate the part to it.
- In `annotations`, `to` and `around` name elements or relations.

```yaml
kind: component-diagram
version: 1
name: Shop
elements:
  - id: storefront
    name: Storefront
    stereotype: web app
  - id: ordering-api
    type: interface
    name: Ordering
  - id: backend
    type: package
    name: Backend
  - id: orders
    name: Orders
    stereotype: service
    parent: backend
  - id: database
    name: Order database
    stereotype: database
    parent: backend
relations:
  - id: storefront-ordering
    kind: requires
    from: storefront
    to: ordering-api
  - id: orders-ordering
    kind: provides
    from: orders
    to: ordering-api
  - id: orders-database
    kind: depends-on
    from: orders
    to: database
    label: stores orders
annotations:
  - id: note-database
    type: note
    text: Ask the operators before a change.
    to: database
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/component-diagram-format.md>
