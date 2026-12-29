// Which fence and which link of a page is a diagram: the names of the YAML files of the kinds say it.

import type { KindRegistry } from '@gravionlabs/cartouche-format';

const YAML_PATTERN = /^\*\.(.+)\.yaml$/;

/** The languages of the fences that hold a diagram: `flow` for a kind with the files `*.flow.yaml`. */
export function fenceLanguages(registry: KindRegistry): readonly string[] {
  const languages = registry
    .all()
    .flatMap(({ filePatterns }) =>
      filePatterns.flatMap((pattern) => YAML_PATTERN.exec(pattern)?.[1] ?? []),
    );
  // Several kinds share one name of files.
  return [...new Set(languages)];
}
