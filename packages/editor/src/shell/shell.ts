import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { DocumentTabs } from './document-tabs';
import { FileActions, NewDocuments } from './file-actions';
import { EditorToolbar } from './toolbar';

/**
 * The frame of the editor: the tabs, the editor of the document shown and the toolbar over its
 * canvas. Only that editor is mounted, with the injector of its document. It fills its parent and
 * knows no kind of diagram.
 */
@Component({
  selector: 'cx-shell',
  imports: [DocumentTabs, EditorToolbar, FileActions, NgComponentOutlet],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly registry = inject(DocumentRegistry);

  /** The address of the icon of the program, shown while no document is open. */
  readonly icon = input<string>();

  /** The active document as a list, so that another document gets another editor. */
  protected readonly shown = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  /** Why a new document could not be made. */
  protected readonly failure = inject(NewDocuments).failure;

  protected canvasOf(document: OpenDocument) {
    return document.injector.get(CanvasControls).canvas();
  }
}
