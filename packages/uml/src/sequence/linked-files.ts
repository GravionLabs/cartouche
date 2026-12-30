// The files that the references of a sequence diagram name, and what is wrong with them.

import {
  type Finding,
  isRelativePath,
  type LinkedFileSupport,
} from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import {
  type InteractionRef,
  isFragment,
  isRef,
  SEQUENCE_DIAGRAM_KIND,
  type SequenceDiagram,
  type SequenceItem,
} from './model';
import {
  SEQUENCE_FINDING_SEVERITY,
  type SequenceFinding,
  type SequenceFindingCode,
} from './validate';

type Link = InteractionRef & { readonly file: string };

/** The references with a relative path; validation reports the other paths. */
const linksOf = (items: readonly SequenceItem[]): readonly Link[] =>
  items.flatMap((item) => {
    if (isFragment(item)) {
      return [item, ...(item.else ?? [])].flatMap(({ messages }) => linksOf(messages));
    }
    return isRef(item) && item.file !== undefined && isRelativePath(item.file)
      ? [{ ...item, file: item.file }]
      : [];
  });

export const sequenceLinkedFiles: LinkedFileSupport<SequenceDiagram> = {
  paths: (diagram) => [...new Set(linksOf(diagram.messages).map(({ file }) => file))],

  findings(diagram, files): readonly Finding[] {
    const paths = new Map(
      sequenceElements(diagram).map(({ elementId, path }) => [elementId, path]),
    );
    const about = (code: SequenceFindingCode, id: string, message: string): SequenceFinding => ({
      severity: SEQUENCE_FINDING_SEVERITY[code],
      code,
      message,
      elementId: id,
      path: paths.get(id)!,
    });

    return linksOf(diagram.messages).flatMap(({ id, file }) => {
      const linked = files.get(file);
      if (!linked) return [];
      const what = `The file "${file}" of the reference "${id}"`;
      if (!linked.found) return [about('file-not-found', id, `${what} does not exist`)];
      // Not what it is instead: a finding says nothing of the content of another file.
      return linked.kind === SEQUENCE_DIAGRAM_KIND
        ? []
        : [about('file-not-a-sequence-diagram', id, `${what} is not a sequence diagram`)];
    });
  },
};
