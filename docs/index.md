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
  - title: Editor in the browser
    details: Draw and edit both kinds, with the YAML next to the diagram, a list of problems, and export to SVG, PNG, Mermaid and Markdown.
    link: /guide/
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
    details: The command line finds mistakes with file and line and exports SVG, PNG, Mermaid and Markdown.
    link: /guide/getting-started/#check-it
  - title: Coding agents
    details: A skill lets an agent write a diagram, check it and export the picture.
    link: /guide/agents/
---

## The editor

<img class="dark:sl-hidden" src="images/guide/class-inspector-light.png" alt="A class diagram in the editor, with the inspector of the class Order">
<img class="light:sl-hidden" src="images/guide/class-inspector-dark.png" alt="A class diagram in the editor, with the inspector of the class Order">

<img class="dark:sl-hidden" src="images/guide/sequence-fragment-light.png" alt="A sequence diagram in the editor, with loop, alt and opt fragments">
<img class="light:sl-hidden" src="images/guide/sequence-fragment-dark.png" alt="A sequence diagram in the editor, with loop, alt and opt fragments">

<img class="dark:sl-hidden" src="images/guide/source-panel-light.png" alt="A class diagram next to its YAML in the source panel">
<img class="light:sl-hidden" src="images/guide/source-panel-dark.png" alt="A class diagram next to its YAML in the source panel">
