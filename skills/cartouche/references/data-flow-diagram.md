# Data flow diagrams

Where data comes from, what works on it, where it rests and which trust boundaries it crosses: what a threat model starts from. Lists: `elements`, `flows` and `annotations`. `cartouche lint` finds mistakes of the diagram, not threats; do not tell the user that a clean diagram is a secure system.

- The diagram has `name`, an optional `description`, `direction` (`top-bottom`, `bottom-top`, `left-right`, `right-left`) and `spacing`.
- An element has `id` and `name`, and may have `type`, `description`, `color`, `position` and `parent`.
- `type` is `process` (the default, leave it out), `external` (a person or system outside of what is described), `store` (where data rests) or `boundary` (a trust boundary).
- An element inside a boundary names it in `parent`; the list is flat and boundaries nest. Only a boundary can be a parent, and one with others inside has no `position`.
- A flow has `id`, `from`, `to`, and may have `text` (which data) and `protocol` (how it is sent). An answer is a flow of its own.
- One end of each flow is a process, and each process has a flow in and a flow out.
- Which boundaries a flow crosses is not written: it follows from where its ends lie. The Markdown page (`--to md`) lists these flows under "Flows across trust boundaries".
- In `annotations`, `to` and `around` name elements or flows.

```yaml
kind: data-flow-diagram
version: 1
name: Sign in
elements:
  - id: user
    type: external
    name: User
  - id: server
    type: boundary
    name: Server
  - id: check
    name: Check the password
    parent: server
  - id: network
    type: boundary
    name: Private network
    parent: server
  - id: accounts
    type: store
    name: Accounts
    parent: network
flows:
  - id: credentials
    from: user
    to: check
    text: email, password
    protocol: HTTPS
  - id: lookup
    from: accounts
    to: check
    text: password hash
    protocol: SQL over TLS
  - id: session
    from: check
    to: user
    text: session cookie
    protocol: HTTPS
annotations:
  - id: open-question
    type: note
    text: To be agreed with the team.
    to: credentials
  - id: first-release
    type: frame
    name: First release
    around:
      - check
      - accounts
```

All fields: <https://github.com/GravionLabs/cartouche/blob/main/docs/specs/data-flow-diagram-format.md>
