import {
  type ClipboardContent,
  type DocumentSession,
  type FileRef,
  type Host,
  type HostAbility,
  HostError,
  type HostExtensionToken,
  HostUnsupportedError,
  type OpenedFile,
  type Question,
  type RecentFile,
  type SessionDocument,
  takesPictures,
  writePicture,
} from '@gravionlabs/cartouche-editor';
import {
  type EditorMessage,
  type HostMessage,
  parseHostMessage,
  PROTOCOL_VERSION,
} from '@gravionlabs/cartouche-editor-protocol';

/** The part of the API of a webview that the host uses. */
export interface VsCodeApi {
  postMessage(message: EditorMessage): void;
}

type Request = EditorMessage extends infer M
  ? M extends EditorMessage
    ? Omit<M, 'v' | 'id'>
    : never
  : never;

interface Waiting {
  resolve(reply: HostMessage): void;
  reject(error: Error): void;
}

/**
 * The host inside a webview of VS Code. VS Code owns the document, with its undo, saving and unsaved
 * state, so its abilities are `document-session`, `linked-files` and, where the clipboard of the
 * webview takes pictures, `clipboard-image`; files are opened and saved by VS Code itself. The page
 * writes a picture to the clipboard itself, as the API of VS Code takes text only. All else goes to
 * the extension as messages of `@gravionlabs/cartouche-editor-protocol`.
 */
export class VsCodeHost implements Host {
  readonly abilities: ReadonlySet<HostAbility>;
  readonly session: DocumentSession;

  private readonly waiting = new Map<string, Waiting>();
  private readonly listeners = new Set<(document: SessionDocument) => void>();
  /** Sets the ids of this page apart from those of one before it, whose answers may come late. */
  private readonly page = Math.random().toString(36).slice(2);
  private lastId = 0;

  constructor(
    private readonly api: VsCodeApi,
    messages: Pick<Window, 'addEventListener'>,
    /** The window of the webview, for its clipboard. */
    private readonly view?: unknown,
  ) {
    this.abilities = new Set<HostAbility>([
      'document-session',
      'linked-files',
      ...(takesPictures(view) ? (['clipboard-image'] as const) : []),
    ]);
    messages.addEventListener('message', (event) => this.receive(event.data));
    this.session = {
      read: async () => this.document(await this.ask({ type: 'read' })),
      onChange: (changed) => {
        this.listeners.add(changed);
        return () => void this.listeners.delete(changed);
      },
      edit: async (text, version) => this.document(await this.ask({ type: 'edit', text, version })),
      draft: (text, version) =>
        api.postMessage({ v: PROTOCOL_VERSION, type: 'draft', text, version }),
    };
  }

  async confirm(question: Question): Promise<string | null> {
    const reply = await this.ask({ type: 'confirm', question });
    return reply.type === 'answer' ? reply.answer : null;
  }

  async copy(content: ClipboardContent): Promise<void> {
    if (content.image) return this.copyPicture(content.image);
    await this.ask({ type: 'copy', text: content.text ?? '' });
  }

  private async copyPicture(image: Uint8Array | Promise<Uint8Array>): Promise<void> {
    if (!takesPictures(this.view)) throw new HostUnsupportedError('clipboard-image');
    await writePicture(this.view, image, refusedPicture);
  }

  extension<X>(_token: HostExtensionToken<X>): X | undefined {
    return undefined;
  }

  async open(): Promise<readonly OpenedFile[] | null> {
    throw new HostUnsupportedError('files');
  }

  async saveAs(): Promise<FileRef | null> {
    throw new HostUnsupportedError('files');
  }

  async exportFiles(): Promise<boolean> {
    throw new HostUnsupportedError('files');
  }

  async save(): Promise<FileRef> {
    throw new HostUnsupportedError('save-in-place');
  }

  watch(): () => void {
    throw new HostUnsupportedError('watch');
  }

  async read(): Promise<OpenedFile> {
    throw new HostUnsupportedError('watch');
  }

  onOpenRequest(): () => void {
    throw new HostUnsupportedError('open-requests');
  }

  async recentFiles(): Promise<readonly RecentFile[]> {
    throw new HostUnsupportedError('recent-files');
  }

  async openRecent(): Promise<OpenedFile | null> {
    throw new HostUnsupportedError('recent-files');
  }

  async openFolder(): Promise<never> {
    throw new HostUnsupportedError('folders');
  }

  async lastFolder(): Promise<never> {
    throw new HostUnsupportedError('folders');
  }

  async listFolder(): Promise<never> {
    throw new HostUnsupportedError('folders');
  }

  async openEntry(): Promise<never> {
    throw new HostUnsupportedError('folders');
  }

  async createFile(): Promise<never> {
    throw new HostUnsupportedError('folders');
  }

  async renameFile(): Promise<never> {
    throw new HostUnsupportedError('folder-edit');
  }

  async deleteFile(): Promise<never> {
    throw new HostUnsupportedError('folder-edit');
  }

  /**
   * The extension knows the file of the document and which diagrams it is, so only the path is sent;
   * VS Code shows the file.
   */
  async openLinked(_open: FileRef, path: string): Promise<null> {
    await this.ask({ type: 'open-linked', path });
    return null;
  }

  /** A webview of VS Code cannot open a print dialog. */
  async print(): Promise<void> {
    throw new HostUnsupportedError('print');
  }

  setCommands(): void {
    throw new HostUnsupportedError('native-menu');
  }

  private ask(request: Request): Promise<HostMessage> {
    const id = `${this.page}-${++this.lastId}`;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.api.postMessage({ v: PROTOCOL_VERSION, id, ...request } as EditorMessage);
    });
  }

  private receive(data: unknown): void {
    const message = parseHostMessage(data);
    if (!message) return;
    if (message.type === 'changed') {
      const changedDocument = sessionDocument(message);
      for (const changed of this.listeners) changed(changedDocument);
      return;
    }
    const waiting = this.waiting.get(message.id);
    if (!waiting) return;
    this.waiting.delete(message.id);
    if (message.type === 'failed') {
      waiting.reject(new HostError(message.code, message.message));
    } else {
      waiting.resolve(message);
    }
  }

  private document(reply: HostMessage): SessionDocument {
    if (reply.type !== 'document') throw new HostError('other', `Unexpected ${reply.type}.`);
    return sessionDocument(reply);
  }
}

function refusedPicture(error: unknown): HostError {
  const { name, message } = error as { name?: string; message?: string };
  return name === 'NotAllowedError'
    ? new HostError('denied', 'VS Code was not allowed to write to the clipboard.', {
        cause: error,
      })
    : new HostError('other', message || 'The clipboard did not take the picture.', {
        cause: error,
      });
}

function sessionDocument({
  text,
  version,
  readOnly,
  file,
}: Extract<HostMessage, { type: 'document' | 'changed' }>): SessionDocument {
  return {
    text,
    version,
    ...(readOnly && { readOnly }),
    ...(file !== undefined && { file: { name: file } }),
  };
}
