import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  inputBinding,
  outputBinding,
  viewChild,
} from '@angular/core';
import { HxButton, HxTooltip } from '@gravionlabs/helix-ui';
import { CanvasControls } from '../canvas/canvas-controls';
import { CoversCanvas } from '../canvas/covers-canvas';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { ShortcutsDialog } from '../shortcuts/shortcuts-dialog';
import { kindShortcuts, mayRun, SHORTCUTS, shortcutOf } from '../shortcuts/shortcuts';
import { DiagramDetails } from './diagram-details';
import { DocumentFiles } from './document-files';
import { DocumentTabs } from './document-tabs';
import { DraftBanner } from './draft-banner';
import { FileChangeBanner } from './file-change-banner';
import { FileActions, NewDocuments } from './file-actions';
import { Icon } from './icon';
import { LazyPart } from './lazy-part';
import { SOURCE_PANEL } from './source-panel-loader';
import { SOURCE_MIN_WIDTH, SourcePanelState } from './source-panel-state';
import { EditorToolbar } from './toolbar';

/**
 * The frame of the editor: the tabs, the editor of the document shown, the card with its name and
 * description and the toolbar over its canvas with the menus of the layout, the grid and the
 * problems, the export menu and, when it is opened, the source panel. Only that editor is mounted,
 * with the injector of its document. It fills its parent and knows no kind of diagram. It listens
 * for the shortcuts of the file actions and `?`, which shows all of them, and opens what the host
 * asks it to, e.g. dropped files. Above the editor it offers the drafts of an earlier session and,
 * for a file that others have changed, to reload it. The other messages about a document are not its
 * part: a program shows `DocumentMessages` in its header.
 */
@Component({
  selector: 'cx-shell',
  // The source panel and the menus are chunks of their own, loaded by `LazyPart`.
  imports: [
    CoversCanvas,
    DiagramDetails,
    DocumentTabs,
    DraftBanner,
    EditorToolbar,
    FileActions,
    FileChangeBanner,
    HxButton,
    HxTooltip,
    Icon,
    LazyPart,
    NgComponentOutlet,
    ShortcutsDialog,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly registry = inject(DocumentRegistry);
  private readonly toggle = viewChild<unknown, ElementRef<HTMLButtonElement>>('sourceToggle', {
    read: ElementRef,
  });
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly lazy = viewChild<LazyPart>('sourceLazy');

  protected readonly sourcePanel = inject(SOURCE_PANEL);
  protected readonly exportMenu = () => import('./export-menu').then((m) => m.ExportMenu);
  protected readonly toolbarMenus = () => import('./toolbar-menus').then((m) => m.ToolbarMenus);
  protected readonly menuBindings = [inputBinding('document', () => this.shown()[0])];
  protected readonly panelBindings = [
    inputBinding('document', () => this.shown()[0]),
    outputBinding('closed', () => this.closeSource()),
  ];

  protected readonly source = inject(SourcePanelState);
  protected readonly minWidth = SOURCE_MIN_WIDTH;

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
  private readonly dialog = viewChild.required(ShortcutsDialog);

  /** The shared shortcuts this host has. */
  private readonly shared = SHORTCUTS.filter(
    ({ group }) => group !== 'File' || this.files.available,
  );

  /**
   * What the dialog shows: the shared ones and those of the kind of the active document; without a
   * document only what works then.
   */
  protected readonly shortcuts = computed(() => {
    const active = this.registry.active();
    if (!active) return this.shared.filter(({ withoutDocument }) => withoutDocument);
    return [...this.shared, ...(active.module.shortcuts ?? []), ...kindShortcuts(active.commands)];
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
  }

  /**
   * Open, Save and Save as, also while the user types: the browser's own dialogs for these keys
   * never show. And `?`, outside fields.
   */
  protected onKey(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, this.shared);
    if (!shortcut || (shortcut.group !== 'File' && shortcut.id !== 'shortcuts')) return;
    event.preventDefault();
    // Not while a question is asked.
    if (!mayRun(event, shortcut, this.document)) return;
    if (shortcut.id === 'shortcuts') {
      this.showShortcuts();
    } else if (shortcut.id === 'open') {
      void this.files.open();
    } else {
      // What was just typed in the source panel is saved too.
      (this.lazy()?.instance() as { flush(): void } | undefined)?.flush();
      if (shortcut.id === 'save-as') void this.files.saveAs();
      else void this.files.save();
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

  protected closeSource(): void {
    this.source.setOpen(false);
    this.toggle()?.nativeElement.focus();
  }

  /** Dragging the divider between the diagram and the source panel. */
  protected startResize(event: PointerEvent): void {
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const body = this.body()?.nativeElement.getBoundingClientRect();
      if (body) this.source.resize(body.right - moved.clientX, this.maxWidth());
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    event.preventDefault();
  }

  /** The divider also works from the keyboard: arrows move it, Home and End jump. */
  protected resizeKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 80 : 24;
    const width = this.source.width();
    const next = {
      ArrowLeft: width + step,
      ArrowRight: width - step,
      Home: this.maxWidth(),
      End: SOURCE_MIN_WIDTH,
    }[event.key];
    if (next === undefined) return;
    this.source.resize(next, this.maxWidth());
    event.preventDefault();
  }

  /** The diagram keeps at least a third of the space. */
  private maxWidth(): number {
    const total = this.body()?.nativeElement.getBoundingClientRect().width || window.innerWidth;
    return Math.floor((total * 2) / 3);
  }
}
