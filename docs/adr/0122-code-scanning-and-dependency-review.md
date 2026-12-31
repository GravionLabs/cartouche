# ADR 0122: Code scanning stays the default setup, and a review of dependencies on every pull request

- Status: Accepted
- Date: 2026-12-31
- Issues: #122

## Context

CodeQL runs with the default setup of GitHub (TypeScript, Rust and the workflows, also weekly). Nothing looked at the license or the known gaps of a new dependency: Renovate and the alerts of Dependabot say something about what is already there.

## Decision

### CodeQL stays the default setup

There is no workflow of our own for code scanning while the default setup is enough. The ruleset `main` requires its results (errors, and security findings of severity high or worse). The ruleset `release` does not, because the default setup checks no pull request into `release/next`: a required result would never come. A finding in code that came through `release/next` therefore shows up at the release pull request into `main`.

### Dependency review

`.github/workflows/dependency-review.yml` runs on every pull request into `main` and `release/**`, without a filter by paths, as the job `Dependency review`. It looks at the dependencies a pull request brings in, those of development too, and fails on

- a known gap of severity `high` or worse, and
- a license outside its list.

The list holds the licenses that ask for a notice at most. A license that asks for more, such as LGPL, EPL, MPL-2.0, Artistic-2.0, OFL-1.1 or a proprietary one, is not on it. A license that GitHub cannot detect at all is reported and does not fail.

### How an exception is made

A package is excepted in `allow-dependencies-licenses` of the workflow, by its purl without a version, so that a new version passes. It comes with a comment that names the package, its license, and whether Cartouche ships it. An exception is made only in a pull request that a person reads, and it lifts the license check only: a gap still fails. A license that many packages have and that asks for a notice at most goes into the list instead.

### Actions

Actions of third parties are pinned to a commit, with the version as a comment; Renovate raises both. `GravionLabs/ci@v1` is not pinned, on purpose (`.github/renovate.json5`): it is our own and follows its major tag.

## Consequences

- A pull request that only raises the version of a dependency does not fail for a license it already had. A new platform package of an excepted family, such as a new `sharp-libvips-*`, needs its own line.
- A pull request with a new license or a new excepted package needs a change of the workflow.
- The rulesets require the job by its name once it is there; a new name needs a change of the rulesets.
