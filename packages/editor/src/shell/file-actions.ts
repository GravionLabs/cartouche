import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injectable,
  Injector,
  outputBinding,
  signal,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DeviceStorage } from '../documents/device-storage';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, type DiagramSample, EDITOR_KINDS } from '../documents/editor-kind';
import { fileNameProblem, withEnding } from '../host/file-name';
import type { FolderRef } from '../host/host';
import { HOST } from '../host/host-token';
import { isMac, keyText, shortcutById } from '../shortcuts/shortcuts';
import { DocumentFiles } from './document-files';
import { Icon } from './icon';
import { importFormats } from './import-formats';
import { ImportMenu } from './import-menu';
import { rememberKind } from './last-kind';
import { LazyPart } from './lazy-part';
import type { NewChoice } from './new-dialog';
import { NEW_DIALOG } from './new-dialog-loader';

/** Makes new documents, and keeps why the last one could not be made. */
@Injectable({ providedIn: 'root' })
export class NewDocuments {
  private readonly registry = inject(DocumentRegistry);
  private readonly host = inject(HOST);
  private readonly files = inject(DocumentFiles);
  private readonly storage = inject(DeviceStorage);
  private readonly failed = signal<{ readonly text: string; retry(): void } | null>(null);
  readonly failure = this.failed.asReadonly();

  async create(editor: DiagramEditorKind): Promise<void> {
    this.failed.set(null);
    try {
      await this.registry.create(editor);
      rememberKind(this.storage, editor.id);
    } catch (error) {
      this.fail(editor, error, () => void this.create(editor));
    }
  }

  /**
   * A new document with the content of a sample of a kind. With `unsaved` it counts as changed from
   * the start, so that it is kept as a draft and asked about before it is lost.
   */
  async createSample(
    editor: DiagramEditorKind,
    sample: DiagramSample,
    { unsaved = false } = {},
  ): Promise<void> {
    this.failed.set(null);
    try {
      const { kind } = await editor.load();
      const { model } = kind.parse(await sample.load());
      await this.registry.open(editor, { model, name: sample.name, unsaved });
      rememberKind(this.storage, editor.id);
    } catch (error) {
      this.fail(editor, error, () => void this.createSample(editor, sample, { unsaved }));
    }
  }

  /**
   * A new, empty diagram as a file in a folder of the host, opened: `typed` with the ending of the
   * kind. Resolves to why it was not made, or `null`; no file is ever replaced.
   */
  async createFile(
    folder: FolderRef,
    editor: DiagramEditorKind,
    typed: string,
    patterns: readonly string[],
  ): Promise<string | null> {
    const problem = fileNameProblem(typed);
    if (problem) return problem;
    const ending = editor.filePatterns[0]!.replace(/^\*/, '');
    const name = withEnding(typed, ending);
    const base = name.slice(0, -ending.length);
    if (base === '') return 'Give the file a name.';
    let file;
    try {
      const { kind } = await editor.load();
      const content = kind.serialize(kind.create(base));
      file = await this.host.createFile(folder, name, content, patterns);
    } catch (error) {
      console.error(error);
      return error instanceof Error ? error.message : String(error);
    }
    rememberKind(this.storage, editor.id);
    await this.files.receive(file);
    return null;
  }

  private fail(editor: DiagramEditorKind, error: unknown, retry: () => void): void {
    console.error(error);
    this.failed.set({ text: `The ${editor.label} could not be created.`, retry });
  }
}

/**
 * The actions on files, for the header of a program and for the page without a document: New, which
 * asks for the kind, Open, Import, which asks for the format of another tool, and, while a document is open, Save and Save as. What the host cannot do is left out.
 * Save is the primary button while the document has changes. The shortcuts are the shell's.
 */
@Component({
  selector: 'cx-file-actions',
  imports: [HxButton, Icon, ImportMenu, LazyPart],
  template: `
    @if (kinds.length > 0) {
      <button
        #opener
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-file="new"
        title="New"
        aria-haspopup="dialog"
        (click)="choosing.set(true)"
      >
        <cx-icon name="newFile" />
        <span class="cx-label">New…</span>
      </button>
    }
    @if (choosing()) {
      <cx-lazy
        [load]="newDialog"
        [bindings]="dialogBindings"
        message="The dialog could not be loaded."
      />
    }
    @if (files.available) {
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-file="open"
        [attr.title]="titles.open"
        (click)="files.open()"
      >
        <cx-icon name="open" />
        <span class="cx-label">Open…</span>
      </button>
      @if (formats.length > 0) {
        <cx-import-menu [formats]="formats" />
      }
      @if (active()) {
        <button
          hx-button
          type="button"
          data-file="save"
          [variant]="dirty() ? 'filled' : 'text'"
          [severity]="dirty() ? 'primary' : 'secondary'"
          [attr.title]="titles.save"
          (click)="files.save()"
        >
          <cx-icon name="save" />
          <span class="cx-label">Save</span>
        </button>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          data-file="save-as"
          [attr.title]="titles.saveAs"
          (click)="files.saveAs()"
        >
          <cx-icon name="saveAs" />
          <span class="cx-label">Save as…</span>
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--h-space-1);
    }
    :host:empty {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileActions {
  protected readonly kinds = inject(EDITOR_KINDS);
  protected readonly formats = importFormats(this.kinds);
  private readonly documents = inject(NewDocuments);
  protected readonly choosing = signal(false);
  protected readonly newDialog = inject(NEW_DIALOG);
  protected readonly dialogBindings = [
    outputBinding<NewChoice>('chosen', (choice) => this.create(choice)),
    outputBinding('closed', () => this.close()),
  ];
  protected readonly files = inject(DocumentFiles);
  private readonly injector = inject(Injector);
  private readonly opener = viewChild<unknown, ElementRef<HTMLButtonElement>>('opener', {
    read: ElementRef,
  });
  private readonly registry = inject(DocumentRegistry);
  protected readonly active = this.registry.active;
  protected readonly dirty = computed(() => this.active()?.store.dirty() ?? false);
  protected readonly titles = {
    open: title('Open', 'open'),
    save: title('Save', 'save'),
    saveAs: title('Save as', 'save-as'),
  };

  /** Removes the dialog and gives the focus back to the button that opened it. */
  private close(): void {
    this.choosing.set(false);
    // Only then: while the modal dialog is there, the button cannot take the focus.
    afterNextRender(() => this.opener()?.nativeElement.focus(), { injector: this.injector });
  }

  protected create({ editor, sample }: NewChoice): void {
    this.close();
    void (sample ? this.documents.createSample(editor, sample) : this.documents.create(editor));
  }
}

function title(label: string, id: string): string {
  return `${label} (${keyText(shortcutById(id)!, isMac())})`;
}
