---
title: Cartouche
template: splash
head:
  - tag: title
    content: Cartouche
vpHero:
  name: Cartouche
  text: UML diagrams that live in git
  tagline: Class and sequence diagrams as small YAML files, next to the code they describe.
hero:
  actions:
    - text: Try the editor
      link: /app/
      variant: primary
    - text: Read the guide
      link: /guide/
      variant: secondary
features:
  - title: Class diagrams
    details: Packages, classes, attributes, methods and six kinds of relations, with stereotypes, notes and colors.
    link: /specs/class-diagram-format/
  - title: Sequence diagrams
    details: Participants, messages, fragments such as alt and loop, activations and notes. The order in the file is the layout.
    link: /specs/sequence-diagram-format/
  - title: Plain files
    details: One YAML file per diagram that diffs and reviews like code. Saving the same diagram gives the same bytes.
    link: /guide/getting-started/#write-a-diagram
  - title: Checks and pictures
    details: The command line finds mistakes with file and line. The library lays diagrams out and writes SVG, Mermaid and Markdown.
    link: /guide/getting-started/#check-it
---
