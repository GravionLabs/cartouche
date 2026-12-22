import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, EDITOR_KINDS } from '../documents/editor-kind';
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
 * The actions on files that exist, for the header of a program and for the page without a document.
 * With no kind registered it is empty.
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
}
