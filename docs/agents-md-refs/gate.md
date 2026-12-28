# The gate and CI

A file that a package reads from outside its folder gets a rule with a reason in `scripts/changed-paths.json`.

## File size

The static part of the gate runs `scripts/ratchets/file-size.mjs`: a tracked TypeScript file in `packages/` or `apps/` above 800 lines fails with the advice to split it. The files above 800 lines today are in `scripts/ratchets/file-size-baseline.json` with their line count; a file longer than its entry fails, and no entry is added. `testdata/`, `lint-probe/`, declarations, generated and probe files are not counted. To lower an entry after a split, run `node scripts/ratchets/file-size.mjs --update` and commit the baseline with the split; an entry of a file at or below 800 lines is removed the same way.
