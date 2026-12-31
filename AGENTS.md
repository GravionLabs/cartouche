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

The gate is `scripts/verify.sh --changed --local` (`.agents/config.json`); without arguments `scripts/verify.sh` runs everything, and `--part <part>` one part, among them `vscode`, the tests in VS Code. Only before a release, or with `--whole`, the flow in VS Code runs for every kind and axe runs every view in every theme. The head of the script describes the forms.

## Repo rules

- Every change of code comes with tests. Before a commit, run the tests of what you changed and format, lint and type check of the changed packages. Leave `scripts/verify.sh`, also with `--changed --local`, to the checks of the pull request. Run it here only when the change is about these checks themselves or a person asks for it, once and never two at the same time. When a check of the pull request fails, run that test or step here before you push the fix.
- A TypeScript file in `packages/` or `apps/` has at most 800 lines (`node scripts/ratchets/file-size.mjs`).
- Work goes into `release/next`, never straight into `main`. Cut a branch `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`. `main` only receives the release pull request, as a merge commit; that merge publishes the site and a [release](docs/releasing.md).
- Issues are Epic → Feature → PBI, linked as native sub-issues, dependencies as "blocked by", titles with the level prefix (`[PBI] feat(scope): …`). One branch and one pull request per PBI; its title is a Conventional Commit and its body says `Closes #<PBI>`.

## Read before

- Before adding a package, app, directory or dependency, read `docs/agents-md-refs/workspace.md`.
- Before changing the gate, CI, or what a package reads from outside its folder, read `docs/agents-md-refs/gate.md`.
- Before changing the editor shell, a kind of diagram, a sample, a format or the command, read `docs/agents-md-refs/kinds.md`.
- Before changing UI or using the icon, read `docs/agents-md-refs/ui.md`.
- Before writing an ADR, read `docs/agents-md-refs/adr.md`.

## Adding a rule

Agents do not add rules to this file or to a reference file: write "Suggested AGENTS.md additions" in the pull request description; a person decides. A new rule is non-obvious, has cost time more than once, is specific enough to act on and cannot be a check. Change a statement that became wrong. Never write the state of work here or in a reference file (what is built or missing). Each of these files has at most 8,000 characters; `scripts/check-agents-md.mjs` checks it.
