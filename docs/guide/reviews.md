# Reviews of diagrams

A diagram in git is changed in a pull request like code, but its YAML diff says little to a reviewer. With the action of this repository a pull request lints the diagrams, checks their committed exports and draws what it changes.

## The workflow

This is a complete workflow file, for example `.github/workflows/diagrams.yml`; put the tag of a release for `<tag>`, the first one that has the action or a later one:

```yaml workflow
name: Diagrams

on:
  pull_request:

permissions:
  contents: read

jobs:
  diagrams:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
          fetch-depth: 0 # the history of the base, for the pictures of the changes
      - uses: GravionLabs/cartouche@<tag>
        with:
          files: |
            docs/**/*.uml.yaml
          out-dir: docs/images
```

`files` names the diagrams, `out-dir` the folder of their committed SVG exports. The [command line](command-line.md#in-github-actions) lists all inputs, for example for Markdown exports or dark pictures.

## What a reviewer sees

- A diagram with an error fails the check and is [annotated](command-line.md#annotations) at its line.
- An export that no longer shows its diagram fails the check too; the log of the step names it. [Write it again](command-line.md#several-diagrams-into-a-folder) with the version of the command that the workflow uses, and commit it.
- The changed diagrams are pictures that mark what was added, removed and changed, with the changes in words in the job summary.

## The changed diagrams of a pull request

In a run for a pull request the action also draws what the pull request changes, so that a reviewer need not read the YAML diff. The workflow file above is all it takes; `fetch-depth: 0` is needed, because the diagrams are compared with the commit at which the branch left the base.

- It takes the diagrams among `files` that the pull request adds, changes, renames or deletes.
- A changed diagram is drawn as [`diff --to png`](command-line.md#as-a-picture) of the old and the new file, a renamed one against its old name, a new one as [`export --to png`](command-line.md#export) draws it. A deleted diagram, and one renamed to a name that `files` does not take, is only named.
- The pictures of a run are one artifact. The job summary links it and lists each changed diagram with its picture's file name and the changes in words.
- A diagram of a kind that `diff` does not compare (deployment, C4, mind map) or that cannot be read on one side is named there with the reason. Neither it nor a difference fails the step.
- Without a changed diagram there is no artifact, and the summary says so. In a run that is not for a pull request this part is left out with a notice.
- When the history of the base is missing in the checkout, the step fails and says to set `fetch-depth: 0`. `diff: 'false'` switches this part off.
- No comment is written: `permissions: contents: read` is enough, also for a pull request from a fork.
- Its output `diff-report` is the file with the list, `artifact-url` the link of the artifact.

Use the action on `pull_request`, not on `pull_request_target`: it reads files of the branch, and `pull_request_target` runs with the rights and secrets of the base repository.
