import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, EDITOR_KINDS } from '../documents/editor-kind';
import { DocumentFiles } from './document-files';
import { Icon } from './icon';
import { type NewChoice, NewDialog } from './new-dialog';

/** Makes new documents, and keeps why the last one could not be made. */
@Injectable({ providedIn: 'root' })
export class NewDocuments {
  private readonly registry = inject(DocumentRegistry);
  private readonly failed = signal<string | null>(null);
  readonly failure = this.failed.asReadonly();

  async create(editor: DiagramEditorKind): Promise<void> {
    this.failed.set(null);
    try {
      await this.registry.create(editor);
    } catch (error) {
      this.fail(editor, error);
    }
  }

  /** A new document with the content of the sample of a kind. */
  async createSample(editor: DiagramEditorKind): Promise<void> {
    const { sample } = editor;
    if (!sample) return;
    this.failed.set(null);
    try {
      const { model } = editor.kind.parse(await sample.load());
      await this.registry.open(editor, { model, name: sample.name });
    } catch (error) {
      this.fail(editor, error);
    }
  }

  private fail(editor: DiagramEditorKind, error: unknown): void {
    console.error(error);
    this.failed.set(`The ${editor.kind.label} could not be created.`);
  }
}

/**
 * The actions on files, for the header of a program and for the page without a document: New, which
 * asks for the kind, Open, and, while a document is open, Save and Save as. What the host cannot do is left out.
 * Save is the primary button while the document has changes. The shortcuts are the shell's.
 */
@Component({
  selector: 'cx-file-actions',
  imports: [HxButton, Icon, NewDialog],
  template: `
    @if (kinds.length > 0) {
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-file="new"
        aria-haspopup="dialog"
        (click)="choosing.set(true)"
      >
        <cx-icon name="newFile" />
        New…
      </button>
    }
    @if (choosing()) {
      @defer (on immediate) {
        <cx-new-dialog (chosen)="create($event)" (closed)="choosing.set(false)" />
      } @error {
        <p role="alert">
          The dialog could not be loaded. Check your connection and reload the page.
        </p>
      }
    }
    @if (files.available) {
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        data-file="open"
        [attr.title]="'Open (' + mod + '+O)'"
        (click)="files.open()"
      >
        <cx-icon name="open" />
        Open…
      </button>
      @if (active()) {
        <button
          hx-button
          type="button"
          data-file="save"
          [variant]="dirty() ? 'filled' : 'text'"
          [severity]="dirty() ? 'primary' : 'secondary'"
          [attr.title]="'Save (' + mod + '+S)'"
          (click)="files.save()"
        >
          <cx-icon name="save" />
          Save
        </button>
        <button
          hx-button
          type="button"
          variant="text"
          severity="secondary"
          data-file="save-as"
          [attr.title]="'Save as (' + mod + '+Shift+S)'"
          (click)="files.saveAs()"
        >
          <cx-icon name="saveAs" />
          Save as…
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
  private readonly documents = inject(NewDocuments);
  protected readonly choosing = signal(false);
  protected readonly files = inject(DocumentFiles);
  private readonly registry = inject(DocumentRegistry);
  protected readonly active = this.registry.active;
  protected readonly dirty = computed(() => this.active()?.store.dirty() ?? false);
  protected readonly mod = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')
    ? '⌘'
    : 'Ctrl';

  protected create({ editor, sample }: NewChoice): void {
    this.choosing.set(false);
    void (sample ? this.documents.createSample(editor) : this.documents.create(editor));
  }
}
