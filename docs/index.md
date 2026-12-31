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
  backdrop: true
  frame: true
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

## Diagrams

[Class](guide/class-diagrams.md), [Sequence](guide/sequence-diagrams.md), [State](guide/state-diagrams.md), [Activity](guide/activity-diagrams.md), [Component](guide/component-diagrams.md), [Use case](guide/use-case-diagrams.md), [Deployment](guide/deployment-diagrams.md), [Entity-relationship](guide/er-diagrams.md), [C4](guide/c4-diagrams.md), [Mind map](guide/mind-maps.md), [Flowchart](guide/flowcharts.md) and [Data flow](guide/data-flow-diagrams.md). [Samples](https://gravionlabs.github.io/cartouche/samples/) shows one of each.

## Install

- **Browser:** nothing to install. [Try it online](guide/getting-started.md#try-it-online)
- **VS Code extension:** run `code --install-extension gravionlabs.cartouche-vscode`. [Cartouche in VS Code](guide/vscode.md)
- **Desktop app:** for macOS, Windows and Linux. [Desktop app](guide/install.md#desktop-app)
- **Command line** (Node 22.17 or later):
  `npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz`.
  [Command line](guide/command-line.md)
- **Container:** `docker run -p 127.0.0.1:8080:8080 ghcr.io/gravionlabs/cartouche:latest`, then open
  `http://localhost:8080`. [Container image](guide/install.md#container-image)
