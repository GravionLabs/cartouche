# Coding agents

An AI coding agent can write class and sequence diagrams for you: it writes the YAML file, checks it with the `cartouche` command, fixes what is reported and exports the picture. Cartouche gives it a **skill**, [`skills/cartouche`](../../skills/cartouche/SKILL.md), that explains the two formats and the command.

## Install

1. The command. It is not in a package registry yet, so build it from a clone and install the package (Node 26 and [pnpm](https://pnpm.io/installation) to build; Node 22.17 or later to run):

   ```sh
   git clone https://github.com/GravionLabs/cartouche.git
   cd cartouche
   pnpm install
   pnpm --filter @gravionlabs/cartouche build
   cd packages/cartouche
   npm pack
   npm install -g ./gravionlabs-cartouche-*.tgz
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
- "Check the diagrams in `docs/`." It runs `cartouche lint "docs/**/*.uml.yaml"` and explains the findings.

The agent runs the command on your machine, with the permissions you give it. Cartouche does not read source code by itself: the diagram is as good as what the agent read, so look at the picture.
