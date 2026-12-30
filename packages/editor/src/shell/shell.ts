import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  input,
  inputBinding,
  outputBinding,
  untracked,
  viewChild,
} from '@angular/core';
import { HxButton } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { CoversCanvas } from '../canvas/covers-canvas';
import { DocumentInspector } from '../inspector/document-inspector';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { SETTINGS_TAB } from '../documents/settings-tab';
import { DraftStore } from '../documents/draft-store';
import { type DiagramEditorKind, type DiagramSample, EDITOR_KINDS } from '../documents/editor-kind';
import { FileSessionStore } from '../documents/file-session';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { KeyRuns } from '../shortcuts/key-runs';
import { ShortcutsDialog } from '../shortcuts/shortcuts-dialog';
import { kindShortcuts, mayRun, SHORTCUTS, shortcutOf } from '../shortcuts/shortcuts';
import { DiagramDetails } from './diagram-details';
import { DiagramPrinter } from './diagram-printer';
import { DocumentFiles } from './document-files';
import { DocumentTabs } from './document-tabs';
import { DraftBanner } from './draft-banner';
import { FileChangeBanner } from './file-change-banner';
import { FileActions, NewDocuments } from './file-actions';
import { FOLDER_OPENER } from './folder-opener';
import { Find } from './find';
import { LazyPart } from './lazy-part';
import { MenuCommands } from './menu-commands';
import { RecentFiles } from './recent-files';
import { TOOLBAR_MENUS } from './menu-loaders';
import { SOURCE_PANEL } from './source-panel-loader';
import { SourcePanelState } from './source-panel-state';
import { SourceResizer } from './source-resizer';
import { EditorToolbar } from './toolbar';

/**
 * The frame of the editor: the tabs, the editor of the document shown (or the settings, a tab of
 * the program, see `SETTINGS_TAB`), its inspector floating over
 * the canvas unless it is docked elsewhere, the card with its name and
 * description and the toolbar over its canvas with the menus of the layout, the grid and the
 * problems and, when it is opened and not docked elsewhere, the source panel. Only that editor is mounted,
 * with the injector of its document. It fills its parent and knows no kind of diagram. It listens
 * for the shortcuts of the file actions, of printing, of the command palette and `?`, which shows all of them, and opens what the host
 * asks it to, e.g. dropped files. The unsaved documents of an earlier session are open again at the
 * start, and after them the file tabs, for a host that keeps them. Above the editor it offers to
 * rescue a draft that could not be opened and, for a file that others have changed, to reload it.
 * The other messages and the actions on a document are not its part: a program says that drafts were
 * reopened (`DraftStore.reopened`) and shows `DocumentMessages`, `FileActions`, `ExportAction` and
 * `ViewActions` in its header.
 *
 * Without a document it shows the start page: the icon and the name of the program, New and Open,
 * Open Folder where there is a `FOLDER_OPENER`, the
 * recent files and the first sample of each kind that has samples, which opens as an unsaved copy.
 */
@Component({
  selector: 'cx-shell',
  // The source panel and the menus are chunks of their own, loaded by `LazyPart`.
  imports: [
    CoversCanvas,
    DiagramDetails,
    DocumentInspector,
    DocumentTabs,
    DraftBanner,
    EditorToolbar,
    Find,
    FileActions,
    FileChangeBanner,
    HxButton,
    LazyPart,
    NgComponentOutlet,
    ShortcutsDialog,
    SourceResizer,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly registry = inject(DocumentRegistry);
  protected readonly settings = inject(SETTINGS_TAB);
  protected readonly hasTabs = computed(() => this.registry.tabIds().length > 0);
  protected readonly settingsShown = this.registry.settingsShown;
  private readonly lazy = viewChild<LazyPart>('sourceLazy');

  protected readonly sourcePanel = inject(SOURCE_PANEL);
  protected readonly toolbarMenus = inject(TOOLBAR_MENUS);
  protected readonly menuBindings = [inputBinding('document', () => this.shown()[0])];
  protected readonly panelBindings = [
    inputBinding('document', () => this.shown()[0]),
    outputBinding('closed', () => this.source.close()),
  ];

  protected readonly source = inject(SourcePanelState);

  /** Leaves the floating inspector out: the program shows it in a `cx-inspector-panel`. */
  readonly dockedInspector = input(false);

  /** Leaves the source panel out: the program shows it in a `cx-docked-source-panel`. */
  readonly dockedSource = input(false);

  /** The address of the icon of the program, shown while no document is open. */
  readonly icon = input<string>();

  /** The name of the program, the heading of the start page. */
  readonly name = input<string>();

  /** The first sample of each kind that has one, for the start page. */
  protected readonly samples = inject(EDITOR_KINDS).flatMap((editor) =>
    editor.samples?.length ? [{ editor, sample: editor.samples[0]! }] : [],
  );
  private readonly newDocuments = inject(NewDocuments);
  /** Set where the program shows a folder and the host can open one. */
  protected readonly folders = inject(HOST).abilities.has('folders') ? inject(FOLDER_OPENER) : null;
  private openingSample = false;

  /** The active document as a list, so that another document gets another editor. */
  protected readonly shown = computed(() => {
    const active = this.registry.active();
    return active ? [active] : [];
  });
  /** Why a new document could not be made. */
  protected readonly failure = inject(NewDocuments).failure;

  protected readonly files = inject(DocumentFiles);
  /** Until the drafts are open, the page without a document would only flash. */
  protected readonly restored = inject(DraftStore).ready;
  private readonly document = inject(DOCUMENT);
  private readonly dialog = viewChild.required(ShortcutsDialog);
  private readonly tabs = viewChild(DocumentTabs);
  private readonly runs = inject(KeyRuns);
  private readonly printer = inject(DiagramPrinter);
  private readonly commands = inject(MenuCommands);
  protected readonly recent = inject(RecentFiles);

  /** The shared shortcuts this host and program have. */
  private readonly shared = SHORTCUTS.filter(
    ({ id, group }) =>
      (id === 'print' ? this.printer.available : group !== 'File' || this.files.available) &&
      (id !== 'settings' || !!this.settings),
  );

  /**
   * What the dialog shows: the shared ones and those of the kind of the active document; without a
   * document only what works then, and on the settings tab also what changes and closes tabs.
   */
  protected readonly shortcuts = computed(() => {
    const active = this.registry.active();
    if (!active) {
      const tabs = this.registry.settingsShown();
      return this.shared.filter(
        ({ withoutDocument, group }) => withoutDocument || (tabs && group === 'Documents'),
      );
    }
    const shared = this.shared.filter(({ id }) => id !== 'find' || active.searchable);
    return [...shared, ...(active.module.shortcuts ?? []), ...kindShortcuts(active.commands)];
  });

  constructor() {
    const host = inject(HOST);
    if (host.abilities.has('open-requests')) {
      const stop = host.onOpenRequest(
        (file) => void this.files.receive(file),
        (error) => this.files.report(error.message),
      );
      inject(DestroyRef).onDestroy(stop);
    }
    void this.recent.refresh();
    void inject(FileSessionStore).restored.then((failure) => {
      if (failure) this.files.report(failure);
    });
    const disconnect = this.commands.connect({
      open: () => void this.files.open(),
      save: () => this.save(false),
      saveAs: () => this.save(true),
      print: () => this.print(),
      closeTab: (id) => void this.tabs()?.close(id),
      settings: this.settings ? () => this.registry.openSettings() : undefined,
      help: () => this.showShortcuts(),
    });
    inject(DestroyRef).onDestroy(disconnect);
    if (host.abilities.has('native-menu')) {
      effect(() => {
        const commands = this.commands.commands();
        untracked(() => host.setCommands(commands));
      });
    }
  }

  /**
   * Open, Save, Save as and, with a diagram, Print, also while the user types: the browser's own
   * dialogs for these keys never show. So the keys of the command palette, which the program shows. And `?` and those of
   * the settings, outside fields.
   */
  protected onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, this.shared);
    if (!shortcut) return;
    const { id, group } = shortcut;
    if (group !== 'File' && group !== 'Help' && id !== 'settings') return;
    // Without a diagram the key stays the browser's.
    if (id === 'print' && !this.registry.active()) return;
    event.preventDefault();
    // Not while a question is asked.
    if (!mayRun(event, shortcut, this.document) || !this.runs.claim(shortcut.id, 'key')) return;
    if (shortcut.id === 'palette') {
      this.commands.askForPalette();
    } else if (shortcut.id === 'shortcuts') {
      this.showShortcuts();
    } else if (shortcut.id === 'settings') {
      this.registry.openSettings();
    } else if (shortcut.id === 'open') {
      void this.files.open();
    } else if (shortcut.id === 'print') {
      this.print();
    } else {
      this.save(shortcut.id === 'save-as');
    }
  }

  private print(): void {
    const active = this.registry.active();
    if (!active) return;
    this.flushSource();
    void this.printer.print(active);
  }

  /** What was just typed in the source panel is part of the diagram, to save or to print it. */
  private flushSource(): void {
    (this.lazy()?.instance() as { flush(): void } | undefined)?.flush();
    this.source.flushDocked();
  }

  private save(as: boolean): void {
    this.flushSource();
    if (as) void this.files.saveAs();
    else void this.files.save();
  }

  /** One at a time: a second click while the sample loads would open a second copy. */
  protected async openSample({
    editor,
    sample,
  }: {
    editor: DiagramEditorKind;
    sample: DiagramSample;
  }): Promise<void> {
    if (this.openingSample) return;
    this.openingSample = true;
    try {
      await this.newDocuments.createSample(editor, sample, { unsaved: true });
    } finally {
      this.openingSample = false;
    }
  }

  protected showShortcuts(): void {
    this.dialog().open();
  }

  protected controlsOf(document: OpenDocument) {
    return document.injector.get(CanvasControls);
  }

  protected canvasOf(document: OpenDocument) {
    return this.controlsOf(document).canvas();
  }

  protected selectionOf(document: OpenDocument) {
    return document.injector.get(Selection);
  }
}
