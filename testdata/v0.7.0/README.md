# Diagram files of release 0.7.0

**Never edit a file of this folder.** It shows what a user of 0.7.0 holds, and [version 1 only grows](../../docs/adr/0014-changes-of-version-1-until-1-0.md): when [the spec](../../packages/cartouche/test/releases.spec.ts) fails, the code is wrong, not the file.

- `files/` – the samples as they were at the tag `v0.7.0`.
- `expected/` – the text that a file is written back as after reading it. It is the same as `files/`: no file changes when it is read and written.
