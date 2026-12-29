# Diagram files of release 0.3.0

**Never edit a file of this folder.** It shows what a user of 0.3.0 holds, and [version 1 only grows](../../docs/adr/0014-changes-of-version-1-until-1-0.md): when [the spec](../../packages/cartouche/test/releases.spec.ts) fails, the code is wrong, not the file.

- `files/` – the samples as they were at the tag `v0.3.0`.
- `expected/` – the text that a file is written back as after reading it. It is the same as `files/`: no file changes when it is read and written.
- `container.c4.yaml`, `context.c4.yaml` and `launch.mindmap.yaml` have no sample in the release's `samples/` folder. They were taken from the tag `v0.3.0` at `testdata/c4-diagram/` and `testdata/mindmap/`, because 0.3.0 already had the kinds C4 diagram and mind map. Their `expected/` copies are the same. The file `placed.c4.yaml` of that tag is left out: it is invalid on purpose.
