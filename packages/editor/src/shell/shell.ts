import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { HOST } from '../host/host-token';
import { DocumentFiles } from './document-files';
import { DocumentTabs } from './document-tabs';
import { FileActions, NewDocuments } from './file-actions';
import { EditorToolbar } from './toolbar';

/**
 * The frame of the editor: the tabs, the editor of the document shown and the toolbar over its
 * canvas. Only that editor is mounted, with the injector of its document. It fills its parent and
 * knows no kind of diagram. It listens for the shortcuts of the file actions and opens what the
 * host asks it to, e.g. dropped files.
 */
@Component({
  selector: 'cx-shell',
  imports: [DocumentTabs, EditorToolbar, FileActions, HxButton, NgComponentOutlet],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  host: { '(document:keydown)': 'onKey($event)' },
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

  protected readonly files = inject(DocumentFiles);
  private readonly document = inject(DOCUMENT);

  constructor() {
    const host = inject(HOST);
    if (host.abilities.has('open-requests')) {
      const stop = host.onOpenRequest(
        (file) => void this.files.receive(file),
        (error) => this.files.report(error.message),
      );
      inject(DestroyRef).onDestroy(stop);
    }
  }

  /**
   * Open, Save and Save as, also while the user types. The browser's own dialogs for these keys
   * never show.
   */
  protected onKey(event: KeyboardEvent): void {
    if (!this.files.available || event.defaultPrevented || event.altKey) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key !== 'o' && key !== 's') return;
    event.preventDefault();
    // Not while a question is asked.
    if (event.repeat || this.document.querySelector('dialog[open]')) return;
    if (key === 'o') void this.files.open();
    else if (event.shiftKey) void this.files.saveAs();
    else void this.files.save();
  }

  protected canvasOf(document: OpenDocument) {
    return document.injector.get(CanvasControls).canvas();
  }
}
