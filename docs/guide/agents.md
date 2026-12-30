# Coding agents

An AI coding agent can write class, sequence, state, activity, component, use case, deployment, entity-relationship, C4 and data flow diagrams, mind maps and flowcharts for you: it writes the YAML file, checks it with the `cartouche` command, fixes what is reported and exports the picture. Cartouche gives it a **skill**, [`skills/cartouche`](../../skills/cartouche/SKILL.md), that explains these formats and the command.

## Install

1. The command, from the latest release. It needs Node 22.17 or later:

   ```sh
   npm install -g https://github.com/GravionLabs/cartouche/releases/latest/download/cartouche.tgz
   ```

   `cartouche --help` shows that it is there.

2. The skill, for your agent. It is one folder in the [Agent Skills](https://agentskills.io) format:

   | Agent | Install |
   | :-- | :-- |
   | **Claude Code** | `/plugin marketplace add GravionLabs/cartouche`, then `/plugin install cartouche@cartouche` |
   | **GitHub Copilot** | `gh skill install GravionLabs/cartouche cartouche` (into the repository; add `--scope user` for all your projects) |
   | **Cursor, Codex, Gemini CLI and others** | `gh skill install GravionLabs/cartouche cartouche --agent <agent>` (`gh skill install --help` lists them) |

## What to ask

- "Draw a class diagram of the order module in `docs/`." The agent reads the code, writes `*.uml.yaml`, lints it until it is clean and exports an SVG.
- "Draw what happens when a customer places an order." The same with a sequence diagram.
- "Draw the data model of the shop." The same with an entity-relationship diagram, in a `*.er.yaml` file.
- "Show the containers of the shop and what they talk to." The same with a C4 diagram, in a `*.c4.yaml` file.
- "Make a mind map of the open points of this release." The same with a mind map, in a `*.mindmap.yaml` file.
- "Draw how a refund is decided as a flowchart." The same with a flowchart, in a `*.flow.yaml` file.
- "Show where the data of a login goes and which trust boundaries it crosses." A data flow diagram, in a `*.dfd.yaml` file.
- "Check the diagrams in `docs/`." It runs `cartouche lint "docs/**/*.{uml,er,c4,mindmap,flow,dfd}.yaml"` and explains the findings.

The agent runs the command on your machine, with the permissions you give it. Cartouche reads C# code by itself, the types, their members and relations with [`cartouche import`](command-line.md#import-code) (see [class diagrams from code](class-diagrams-from-code.md)): otherwise the diagram is as good as what the agent read, so look at the picture.
