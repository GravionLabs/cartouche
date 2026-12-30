---
title: Cartouche
template: splash
head:
  - tag: title
    content: Cartouche
vpHero:
  name: Cartouche
  text: Draw diagrams. Review them like code.
  tagline: An open-source visual editor that keeps each diagram as a YAML file in git.
hero:
  actions:
    - text: Try the editor
      link: /app/
      variant: primary
    - text: Install
      link: /guide/install/
      variant: secondary
features:
  - title: Draw in the editor
    details: Draw diagrams with the mouse or the keyboard. The YAML stands beside the picture, with a list of problems.
    link: /guide/
  - title: One file per diagram
    details: Each diagram is a small YAML file in git, next to the code it describes. It diffs and merges like code.
    link: /guide/getting-started/#write-a-diagram
  - title: Review the changes
    details: A pull request checks the diagrams and shows pictures of what changed. Reviewers need not read the YAML diff.
    link: /guide/reviews/
  - title: Coding agents
    details: A skill lets an agent write a diagram, check it and export the picture.
    link: /guide/agents/
---

Cartouche runs in the [browser](guide/getting-started.md#try-it-online), in [VS Code](guide/vscode.md), as a [desktop app](guide/install.md#desktop-app), on the [command line](guide/command-line.md) and in a [container](guide/install.md#container-image).
