# Fixtures of the action

`.github/workflows/action-test.yml` uses `action.yml` from the checkout with them. The diagrams of its job `changed diagrams` are copies of `docs/examples/` and `samples/` that the job changes itself.

- `exports/`: the SVG of `docs/examples/`, light and, as `*-dark.svg`, dark, written by the command of release 0.3.0, which the workflow installs. `docs/images/examples/` is written by a build of this repository, which may draw differently.
- `outdated/`: the light exports, one of them edited.
- `broken.uml.yaml`: a diagram with an error.
