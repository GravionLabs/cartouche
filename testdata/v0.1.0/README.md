# Diagram files of release 0.1.0

**Never edit a file of this folder.** It shows what a user of 0.1.0 holds, and [version 1 only grows](../../docs/adr/0014-changes-of-version-1-until-1-0.md): when [the spec](../../packages/cartouche/test/releases.spec.ts) fails, the code is wrong, not the file.

- `files/` – the samples as they were at the tag `v0.1.0`.
- `expected/` – the text that a file is written back as after reading it. `media-player.uml.yaml` differs from its file only in `on` and `On` without quotes, which YAML 1.2 reads as the same text.
