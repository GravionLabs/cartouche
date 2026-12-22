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
import { isMac, keyText, shortcutById } from '../shortcuts/shortcuts';
import { DocumentFiles } from './document-files';
import { Icon } from './icon';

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
      console.error(error);
      this.failed.set(`The ${editor.kind.label} could not be created.`);
    }
  }
}

/**
 * The actions on files, for the header of a program and for the page without a document: New per
 * kind, Open, and, while a document is open, Save and Save as. What the host cannot do is left out.
 * Save is the primary button while the document has changes. The shortcuts are the shell's.
 */
@Component({
  selector: 'cx-file-actions',
  imports: [HxButton, Icon],
  template: `
    @for (editor of kinds; track editor.kind.id) {
      <button
        hx-button
        type="button"
        variant="text"
        severity="secondary"
        (click)="documents.create(editor)"
      >
        <cx-icon name="newFile" />
        New {{ editor.kind.label }}
      </button>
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
        Open…
      </button>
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
          Save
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
  protected readonly documents = inject(NewDocuments);
  protected readonly files = inject(DocumentFiles);
  private readonly registry = inject(DocumentRegistry);
  protected readonly active = this.registry.active;
  protected readonly dirty = computed(() => this.active()?.store.dirty() ?? false);
  protected readonly titles = {
    open: title('Open', 'open'),
    save: title('Save', 'save'),
    saveAs: title('Save as', 'save-as'),
  };
}

function title(label: string, id: string): string {
  return `${label} (${keyText(shortcutById(id)!, isMac())})`;
}
