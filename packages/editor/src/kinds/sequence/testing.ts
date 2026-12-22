// A diagram for the tests of this editor: three participants, a self message and a frame.
export const SAMPLE = `kind: sequence-diagram
version: 1
name: Sample
participants:
  - id: a
    name: Alice
    kind: actor
  - id: b
    name: Bob
    kind: participant
  - id: c
    name: Carl
    kind: database
messages:
  - id: first
    from: a
    to: b
    text: hello
    kind: sync
    activate: true
  - id: second
    from: b
    to: b
    text: think
    kind: async
  - fragment: alt
    label: yes
    messages:
      - id: inside
        from: b
        to: a
        text: ok
        kind: reply
    else:
      - label: no
        messages:
          - id: other
            from: b
            to: c
            text: store
            kind: sync
  - id: last
    from: c
    to: a
    text: gone
    kind: destroy
`;
