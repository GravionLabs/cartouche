// Follows Ariadne (https://github.com/GravionLabs/ariadne): packages/editor-protocol/src/index.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/**
 * The messages between the extension host of VS Code and the editor in its webview. Every message is a
 * plain object with `v`, the version of the protocol, and `type`. What arrives is read by
 * {@link parseEditorMessage} or {@link parseHostMessage}; anything else is ignored.
 *
 * The editor asks and the extension answers: a request has an `id`, and so has its answer; only
 * {@link EditorMessage} `draft` has neither. An answer
 * with an id nobody waits for, such as one that arrives twice, is ignored. Only {@link HostMessage}
 * `changed` comes on its own. A text always comes with the version of the document it is, and an edit
 * names the version it was made on.
 */
export const PROTOCOL_VERSION = 1;

export interface Question {
  readonly title: string;
  readonly message: string;
  readonly answers: readonly { readonly id: string; readonly label: string }[];
}

interface Versioned {
  readonly v: typeof PROTOCOL_VERSION;
}

/** Editor → extension. */
export type EditorMessage = Versioned &
  (
    | { readonly type: 'read'; readonly id: string }
    /** Replaces the whole text of the document, made on `version`. */
    | {
        readonly type: 'edit';
        readonly id: string;
        readonly text: string;
        readonly version: number;
      }
    | { readonly type: 'confirm'; readonly id: string; readonly question: Question }
    | { readonly type: 'copy'; readonly id: string; readonly text: string }
    /**
     * Opens the diagram that `path` names, as it is written in the document. The extension alone
     * decides which file that is and whether it may be opened.
     */
    | { readonly type: 'open-linked'; readonly id: string; readonly path: string }
    /**
     * The text the document is to have if the editor is closed now, made on `version`; `null` when
     * the edits sent say it all. Replaces the draft before; an `edit` does too. Has no answer.
     */
    | { readonly type: 'draft'; readonly text: string | null; readonly version: number }
  );

export const FAILURE_CODES = ['changed-on-disk', 'denied', 'not-found', 'other'] as const;
export type FailureCode = (typeof FAILURE_CODES)[number];

/** Extension → editor. */
export type HostMessage = Versioned &
  /** The answer to `read` and to an `edit` that was applied. */
  (
    | {
        readonly type: 'document';
        readonly id: string;
        readonly text: string;
        readonly version: number;
        /** Set when the document cannot be written; the editor then only shows it. */
        readonly readOnly?: true;
        /** The name of the file of the document; left out when it was never saved. */
        readonly file?: string;
      }
    | {
        readonly type: 'failed';
        readonly id: string;
        readonly code: FailureCode;
        readonly message: string;
      }
    /** The answer to `confirm`; `null` when cancelled. */
    | { readonly type: 'answer'; readonly id: string; readonly answer: string | null }
    | { readonly type: 'copied'; readonly id: string }
    /** The answer to `open-linked`: VS Code shows the diagram. */
    | { readonly type: 'opened'; readonly id: string }
    /** The document changed, and not by an edit of the editor. */
    | {
        readonly type: 'changed';
        readonly text: string;
        readonly version: number;
        readonly readOnly?: true;
        readonly file?: string;
      }
  );

/** A message from the editor, or `null` if `data` is not one (wrong shape, other version). */
export function parseEditorMessage(data: unknown): EditorMessage | null {
  if (!isObject(data) || data['v'] !== PROTOCOL_VERSION) return null;
  const { type, id, text, version } = data;
  if (type === 'draft') {
    return (text === null || isText(text)) && isVersion(version)
      ? { v: PROTOCOL_VERSION, type, text, version }
      : null;
  }
  if (!isText(id)) return null;
  switch (type) {
    case 'read':
      return { v: PROTOCOL_VERSION, type, id };
    case 'edit':
      return isText(text) && isVersion(version)
        ? { v: PROTOCOL_VERSION, type, id, text, version }
        : null;
    case 'confirm': {
      const question = readQuestion(data['question']);
      return question ? { v: PROTOCOL_VERSION, type, id, question } : null;
    }
    case 'copy':
      return isText(text) ? { v: PROTOCOL_VERSION, type, id, text } : null;
    case 'open-linked': {
      const path = data['path'];
      return isText(path) ? { v: PROTOCOL_VERSION, type, id, path } : null;
    }
    default:
      return null;
  }
}

/** A message from the extension, or `null` if `data` is not one. */
export function parseHostMessage(data: unknown): HostMessage | null {
  if (!isObject(data) || data['v'] !== PROTOCOL_VERSION) return null;
  const { type, id, text, version } = data;
  const file = data['file'];
  const about = {
    ...(data['readOnly'] === true && { readOnly: true as const }),
    ...(isText(file) && { file }),
  };
  if (type === 'changed') {
    return isText(text) && isVersion(version)
      ? { v: PROTOCOL_VERSION, type, text, version, ...about }
      : null;
  }
  if (!isText(id)) return null;
  switch (type) {
    case 'document':
      return isText(text) && isVersion(version)
        ? { v: PROTOCOL_VERSION, type, id, text, version, ...about }
        : null;
    case 'failed': {
      const code = FAILURE_CODES.find((candidate) => candidate === data['code']);
      const message = data['message'];
      return code && isText(message) ? { v: PROTOCOL_VERSION, type, id, code, message } : null;
    }
    case 'answer': {
      const answer = data['answer'];
      return answer === null || isText(answer) ? { v: PROTOCOL_VERSION, type, id, answer } : null;
    }
    case 'copied':
    case 'opened':
      return { v: PROTOCOL_VERSION, type, id };
    default:
      return null;
  }
}

function readQuestion(value: unknown): Question | null {
  if (!isObject(value)) return null;
  const { title, message, answers } = value;
  if (!isText(title) || !isText(message) || !Array.isArray(answers)) return null;
  const read = answers.flatMap((answer: unknown) =>
    isObject(answer) && isText(answer['id']) && isText(answer['label'])
      ? [{ id: answer['id'], label: answer['label'] }]
      : [],
  );
  return read.length === answers.length ? { title, message, answers: read } : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isVersion(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
