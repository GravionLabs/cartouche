# AGENTS.md

Rules for humans and coding agents working on Cartouche, a diagram editor for diagrams kept as YAML files. Generated text (docs, issues, commits, code) is written in US English.

## Checks

| Command | Checks |
| :-- | :-- |
| `pnpm install` | installs the workspace; needed before the others |
| `pnpm format:check`, `pnpm lint` | format of all files except Markdown (`pnpm format` fixes it); lint |
| `pnpm typecheck`, `pnpm build`, `pnpm test` | every package |
| `pnpm --filter @gravionlabs/cartouche-format test` | the tests of one package |
| `pnpm --filter @gravionlabs/cartouche-web e2e` | [browser tests](apps/web/e2e/) against the built app (`pnpm build` first), in Chromium, the main path also in Firefox and WebKit; once before: `pnpm --filter @gravionlabs/cartouche-web exec playwright install chromium firefox webkit` (on Linux, `--with-deps` also installs their system libraries). Without Firefox or WebKit it says so and runs without them; in CI it fails |
| `pnpm --filter cartouche-vscode e2e` | the extension in a real VS Code (`pnpm build` first); Linux with `xvfb-run`, elsewhere [see here](apps/vscode/DEVELOPING.md) |
| `pnpm perf` | benchmarks against [their budgets](docs/specs/performance-budgets.md); `pnpm test` does not run them |

The gate is `scripts/verify.sh --changed --local`; the head of the script describes the other forms.

## Repo rules

- Before a commit, run the tests of what you changed and format, lint and type check of the changed packages. Leave the gate to the checks of the pull request.
- A file that a package reads from outside its folder gets a rule with a reason in `scripts/changed-paths.json`.
- Work goes into `release/next`, never straight into `main`. Cut a branch `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`. `main` only receives the release pull request, as a merge commit; that merge publishes the site and a [release](docs/releasing.md).

## Read before

- Before adding a package, app, directory or dependency, read `docs/agents-md-refs/workspace.md`.
- Before changing the editor shell, a kind of diagram, a sample, a format or the command, read `docs/agents-md-refs/kinds.md`.
- Before changing UI or using the icon, read `docs/agents-md-refs/ui.md`.
- Before writing an ADR, read `docs/agents-md-refs/adr.md`.

## Adding a rule

Agents do not add rules to this file or to a reference file: write "Suggested AGENTS.md additions" in the pull request description; a person decides. Change a statement that became wrong. Never write the state of work here or in a reference file (what is built or missing).
