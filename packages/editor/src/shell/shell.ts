import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, EDITOR_KINDS } from '../documents/editor-kind';
import { DocumentTabs } from './document-tabs';

/**
 * The frame of the editor: the tabs and the editor of the document shown. Only that editor is
 * mounted, with the injector of its document. It fills its parent and knows no kind of diagram.
 */
@Component({
  selector: 'cx-shell',
  imports: [DocumentTabs, HxButton, NgComponentOutlet],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly registry = inject(DocumentRegistry);
  protected readonly kinds = inject(EDITOR_KINDS);

  /** The active document as a list, so that another document gets another editor. */
  protected readonly shown = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  /** Why a new document could not be made. */
  protected readonly failure = signal<string | null>(null);

  protected async create(editor: DiagramEditorKind): Promise<void> {
    this.failure.set(null);
    try {
      await this.registry.create(editor);
    } catch (error) {
      console.error(error);
      this.failure.set(`The ${editor.kind.label} could not be created.`);
    }
  }
}
