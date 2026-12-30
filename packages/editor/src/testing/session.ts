// What the specs of the sync and of the editor of a hosted document share.
import { DiagramFormatError, readYaml, writeYaml } from '@gravionlabs/cartouche-format';
import { boxEditor, boxKind, type Boxes } from '../documents/testing-kind';
import type { DocumentSession, FileRef, SessionDocument } from '../host/host';
import type { MemoryHost } from '../host/memory-host';

/** The boxes as YAML, as the reader of the files takes YAML alone. */
export const yamlBoxes: typeof boxEditor = {
  ...boxEditor,
  load: async () => ({
    ...(await boxEditor.load()),
    kind: {
      ...boxKind,
      parse: (text) => {
        const { title, boxes } = readYaml(text) as Boxes;
        if (!title) throw new DiagramFormatError('The title is missing.', ['title']);
        return { model: { title, boxes }, notes: [] };
      },
      serialize: ({ title, boxes }) => writeYaml({ kind: 'boxes', title, boxes }),
    },
  }),
};

/** The text of a box diagram. */
export const text = (title: string, ...boxes: string[]) =>
  writeYaml({ kind: 'boxes', title, boxes });

/**
 * The session of a `MemoryHost`, watched: it records the edits, can hold back their answers and the
 * changes, and can deliver a change again, as a slow line between editor and host would.
 */
export function watched(host: MemoryHost, readOnly = false, file?: FileRef) {
  const inner = host.session!;
  const edits: { text: string; version: number }[] = [];
  const listeners = new Set<(document: SessionDocument) => void>();
  let gate: Promise<void> | undefined;
  let release = () => {};
  let silent = false;
  /** As a host says it of a document that cannot be written, and of one that is a file. */
  const marked = (document: SessionDocument) => ({
    ...document,
    ...(readOnly && { readOnly }),
    ...(file && { file }),
  });
  const session: DocumentSession = {
    read: async () => marked(await inner.read()),
    onChange: (changed) => {
      listeners.add(changed);
      const stop = inner.onChange((document) => {
        if (!silent) changed(marked(document));
      });
      return () => {
        listeners.delete(changed);
        stop();
      };
    },
    edit: async (text, version) => {
      edits.push({ text, version });
      await gate;
      return inner.edit(text, version);
    },
  };
  Object.defineProperty(host, 'session', { value: session });
  return {
    session,
    edits,
    deliver: (document: SessionDocument) => listeners.forEach((changed) => changed(document)),
    holdEdits: () => void (gate = new Promise<void>((resolve) => (release = resolve))),
    releaseEdits: () => release(),
    /** Changes of the host do not arrive any more, so that only an answer tells of them. */
    holdChanges: () => void (silent = true),
    read: () => inner.read(),
  };
}
