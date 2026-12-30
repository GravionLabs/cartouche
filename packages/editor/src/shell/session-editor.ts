import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  inputBinding,
  outputBinding,
  untracked,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { CoversCanvas } from '../canvas/covers-canvas';
import { ViewMode } from '../canvas/view-mode';
import { DocumentInspector } from '../inspector/document-inspector';
import type { OpenDocument } from '../documents/document-registry';
import { SessionSync, type TypedText } from '../documents/session-sync';
import { Selection } from '../documents/view-state';
import { ShortcutsDialog } from '../shortcuts/shortcuts-dialog';
import { kindShortcuts, mayRun, SHORTCUTS, shortcutOf } from '../shortcuts/shortcuts';
import { DiagramDetails } from './diagram-details';
import { DocumentFiles } from './document-files';
import { DocumentMessages } from './document-messages';
import { Find } from './find';
import { LazyPart } from './lazy-part';
import { TOOLBAR_MENUS } from './menu-loaders';
import { SOURCE_PANEL } from './source-panel-loader';
import { SourcePanelState } from './source-panel-state';
import { SourceResizer } from './source-resizer';
import { EditorToolbar } from './toolbar';
import { ViewActions } from './view-actions';

/**
 * Of the shell alone: files, tabs, the settings, the command palette, and undo and redo, which the
 * host has.
 */
const HOSTED = SHORTCUTS.filter(
  ({ id, group }) =>
    group !== 'File' &&
    group !== 'Documents' &&
    !['undo', 'redo', 'palette', 'settings'].includes(id),
);

/**
 * The editor of a document that the host owns (the ability `document-session`), in place of the
 * `Shell`: canvas, inspector, toolbar, problems and source panel of that one document, and above
 * them `ViewActions`, as there is no header of a program. There are no
 * tabs, files or drafts, and undo, redo and saving are left to the host; their keys are not caught.
 * It fills its parent. A read-only document has no inspector, unless that only shows something, and
 * no button that adds to an empty diagram.
 */
@Component({
  selector: 'cx-session-editor',
  imports: [
    CoversCanvas,
    DiagramDetails,
    DocumentInspector,
    DocumentMessages,
    EditorToolbar,
    Find,
    HxButton,
    LazyPart,
    NgComponentOutlet,
    ShortcutsDialog,
    SourceResizer,
    ViewActions,
  ],
  providers: [SessionSync],
  templateUrl: './session-editor.html',
  styleUrls: ['./shell.css', './session-editor.css'],
  host: {
    '(document:keydown)': 'onKey($event)',
    '(input)': 'onTyped($event)',
    '(change)': 'sync.committed($event.target)',
    // What a key or leaving a field did to the typed text is seen after it.
    '(keyup)': 'reportLater()',
    '(focusout)': 'reportLater()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionEditor {
  protected readonly sync = inject(SessionSync);
  /** For what could not be done, such as copying a picture. */
  protected readonly files = inject(DocumentFiles);
  protected readonly source = inject(SourcePanelState);
  protected readonly viewMode = inject(ViewMode);
  private readonly document = inject(DOCUMENT);
  private readonly dialog = viewChild.required(ShortcutsDialog);
  private readonly lazy = viewChild<LazyPart>('sourceLazy');

  protected readonly sourcePanel = inject(SOURCE_PANEL);
  protected readonly toolbarMenus = inject(TOOLBAR_MENUS);
  protected readonly menuBindings = [inputBinding('document', () => this.shown()[0])];
  protected readonly panelBindings = [
    inputBinding('document', () => this.shown()[0]),
    inputBinding('history', () => false),
    outputBinding('closed', () => this.source.close()),
  ];

  /** The document as a list, so that another one gets another editor; empty while unreadable. */
  protected readonly shown = computed(() => {
    const document = this.sync.document();
    return document && !this.sync.unreadable() ? [document] : [];
  });

  protected readonly shortcuts = computed(() => {
    const document = this.sync.document();
    return [
      ...HOSTED.filter(({ id }) => id !== 'find' || document?.searchable),
      ...kindShortcuts(document?.commands ?? []),
    ];
  });

  constructor() {
    this.sync.typed = () => this.lazy()?.instance() as TypedText | undefined;
    effect(() => {
      const store = this.sync.document()?.store;
      store?.model();
      store?.schemaLine();
      untracked(() => this.sync.changed());
    });
    void this.sync.start();
    const leave = () => {
      this.sync.commitTyped();
      this.sync.typed()?.flush();
      this.sync.flush();
    };
    // What loses the focus is saved by the dialog VS Code may show; what is closed without one has
    // been told to the host as a draft.
    const view = this.document.defaultView;
    view?.addEventListener('pagehide', leave);
    view?.addEventListener('blur', leave);
    inject(DestroyRef).onDestroy(() => {
      view?.removeEventListener('pagehide', leave);
      view?.removeEventListener('blur', leave);
      this.sync.close();
    });
  }

  protected onTyped(event: Event): void {
    const field = event.target;
    this.sync.type(isTextField(field) ? field : undefined);
    // The source panel takes its text over after the event.
    this.reportLater();
  }

  protected reportLater(): void {
    setTimeout(() => this.sync.report());
  }

  protected onKey(event: KeyboardEvent): void {
    // Before the host saves or undoes, it gets what was just done. The key stays the host's.
    if (event.ctrlKey || event.metaKey) {
      this.sync.typed()?.flush();
      this.sync.flush();
    }
    const shortcut = shortcutOf(event, this.shortcuts());
    if (shortcut?.id !== 'shortcuts') return;
    event.preventDefault();
    if (mayRun(event, shortcut, this.document)) this.showShortcuts();
  }

  protected showShortcuts(): void {
    this.dialog().open();
  }

  protected dismiss(): void {
    this.sync.dismiss();
    this.files.dismiss();
  }

  protected retry(): void {
    void this.sync.start();
  }

  protected controlsOf(document: OpenDocument) {
    return document.injector.get(CanvasControls);
  }

  protected selectionOf(document: OpenDocument) {
    return document.injector.get(Selection);
  }
}

function isTextField(element: unknown): element is HTMLInputElement | HTMLTextAreaElement {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && element.type === 'text')
  );
}
