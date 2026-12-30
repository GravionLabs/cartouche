import {
  computed,
  DestroyRef,
  DOCUMENT,
  inject,
  Injectable,
  type Signal,
  signal,
} from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { EDITOR_KINDS } from '../documents/editor-kind';
import { SETTINGS_TAB_ID } from '../documents/settings-tab';
import type { MenuCommand, MenuGroup } from '../host/host';
import { HOST } from '../host/host-token';
import { KeyRuns } from '../shortcuts/key-runs';
import { isTextEntry, OPEN_MODAL, shortcutById } from '../shortcuts/shortcuts';
import { Selection } from '../documents/view-state';
import { HISTORY_EVENT } from '../source/code-editor';
import { PictureCopier } from './copy-picture';
import { DiagramPrinter } from './diagram-printer';
import { DocumentFiles } from './document-files';
import { NewDocuments } from './file-actions';
import { FOLDER_OPENER } from './folder-opener';
import { importFormats } from './import-formats';
import { RecentFiles } from './recent-files';

/** What only the frame of the editor can do. */
export interface MenuActions {
  open(): void;
  save(): void;
  saveAs(): void;
  print(): void;
  closeTab(id: string): void;
  help(): void;
  /** Set where the program has settings. */
  settings?(): void;
}

/** A command of the frame a program has around the editor, such as one that closes its sidebar. */
export interface FrameCommand {
  readonly id: string;
  readonly label: string;
  readonly enabled?: boolean;
  run(): void;
}

/**
 * The commands of the editor, the one list that the native menu and the command palette of a program
 * read, with those a program adds for its own frame. It is empty until the frame of the editor, the
 * `Shell`, is there.
 */
@Injectable({ providedIn: 'root' })
export class MenuCommands {
  private readonly page = inject(DOCUMENT);
  private readonly actions = signal<MenuActions | null>(null);
  private readonly frame = signal<(() => readonly FrameCommand[]) | null>(null);
  /** Whether the focus is in a text field. */
  private readonly typing = signal(false);
  private held = false;
  private fromPalette = false;
  private readonly asked = signal(0);

  /** Goes up with each press of the keys of the command palette, which the program opens. */
  readonly paletteAsked = this.asked.asReadonly();

  /** The commands, again when what they do or whether they can be done changes. */
  readonly commands: Signal<readonly MenuCommand[]> = this.list();

  constructor() {
    const events = ['focusin', 'focusout'] as const;
    // After `focusout` the next element has not got the focus yet.
    const later = () => queueMicrotask(() => this.focused());
    for (const event of events) this.page.addEventListener(event, later);
    inject(DestroyRef).onDestroy(() => {
      for (const event of events) this.page.removeEventListener(event, later);
    });
  }

  /** The frame says what only it can do; returns how to take it back. */
  connect(actions: MenuActions): () => void {
    this.actions.set(actions);
    return () => {
      if (this.actions() === actions) this.actions.set(null);
    };
  }

  /**
   * The program says what its own frame can do, listed under View; `commands` is read again when a
   * signal in it changes. Returns how to take it back.
   */
  addFrame(commands: () => readonly FrameCommand[]): () => void {
    this.frame.set(commands);
    return () => {
      if (this.frame() === commands) this.frame.set(null);
    };
  }

  askForPalette(): void {
    this.asked.update((count) => count + 1);
  }

  /** Runs a command chosen in the palette, whose own dialog is still in the page then. */
  runFromPalette(command: MenuCommand): void {
    this.fromPalette = true;
    try {
      command.run();
    } finally {
      this.fromPalette = false;
    }
  }

  /**
   * Keeps what the focus says about Undo and Redo while something such as the palette borrows it;
   * returns how to follow the focus again.
   */
  holdFocus(): () => void {
    this.focused();
    this.held = true;
    return () => {
      this.held = false;
      // The focus is given back after the palette has closed.
      setTimeout(() => this.focused());
    };
  }

  private focused(): void {
    if (!this.held) this.typing.set(isTextEntry(this.page.activeElement));
  }

  private list(): Signal<readonly MenuCommand[]> {
    const registry = inject(DocumentRegistry);
    const kinds = inject(EDITOR_KINDS);
    const documents = inject(NewDocuments);
    const files = inject(DocumentFiles);
    const formats = files.available ? importFormats(kinds) : [];
    const pictures = inject(PictureCopier);
    const printer = inject(DiagramPrinter);
    const recent = inject(RecentFiles);
    const runs = inject(KeyRuns);
    const page = this.page;
    const folders = inject(HOST).abilities.has('folders') ? inject(FOLDER_OPENER) : null;

    /** A command with the keys of the shortcut of its id. */
    const command = (
      id: string,
      group: MenuGroup,
      label: string,
      run: () => void,
      { enabled = true, shortcut = shortcutById(id)?.keys[0] } = {},
    ): MenuCommand => ({
      id,
      group,
      label,
      enabled,
      shortcut,
      run: () => {
        // As with the keys: not behind a question, and once for a key that the page hears too.
        const modal = this.fromPalette ? 'dialog[open]' : OPEN_MODAL;
        if (!page.querySelector(modal) && runs.claim(id, 'menu')) run();
      },
    });

    /** Undo or redo of the focused field: a code editor has its own history, others the page's. */
    const inField = (field: Element, id: 'undo' | 'redo') => {
      const asked = new CustomEvent(HISTORY_EVENT, { detail: id, bubbles: true, cancelable: true });
      if (field.dispatchEvent(asked)) page.execCommand(id);
    };

    // In a text field, undo and redo are those of the field. macOS hands their keys to a field only
    // through the menu, so they are possible there whatever the diagram has to undo.
    const history = (active: OpenDocument | null): MenuCommand[] =>
      (['undo', 'redo'] as const).map((id) => {
        const store = active?.store;
        const possible = id === 'undo' ? store?.canUndo() : store?.canRedo();
        return command(
          id,
          'Edit',
          id === 'undo' ? 'Undo' : 'Redo',
          () => {
            const focus = page.activeElement;
            if (focus && isTextEntry(focus)) inField(focus, id);
            else store?.[id]();
          },
          { enabled: this.typing() || !!possible },
        );
      });

    const ofDocument = (actions: MenuActions, active: OpenDocument): MenuCommand[] => {
      const canvas = active.injector.get(CanvasControls).canvas();
      const added = active.commands.map((own) =>
        command(own.id, own.group === 'edit' ? 'Edit' : 'View', own.label, () => own.run(), {
          enabled: own.enabled?.() ?? true,
          shortcut: shortcutById(own.id)?.keys[0] ?? own.shortcut,
        }),
      );
      const view = (id: string, label: string, run: () => void) =>
        command(id, 'View', label, run, { enabled: !!canvas });
      return [
        ...(files.available
          ? [
              command('save', 'File', 'Save', () => actions.save()),
              command('save-as', 'File', 'Save As…', () => actions.saveAs()),
            ]
          : []),
        ...(printer.available ? [command('print', 'File', 'Print…', () => actions.print())] : []),
        closeTab(actions, active.id),
        ...(pictures.available
          ? [
              command(
                'copy-picture',
                'Edit',
                'Copy Picture',
                () => void pictures.copyDocument(active),
              ),
            ]
          : []),
        ...added,
        view('zoom-in', 'Zoom In', () => canvas?.zoomIn()),
        view('zoom-out', 'Zoom Out', () => canvas?.zoomOut()),
        view('fit', 'Fit to Screen', () => canvas?.fit()),
        command('zoom-selection', 'View', 'Zoom to Selection', () => canvas?.fitSelection(), {
          enabled: !!canvas && active.injector.get(Selection).ids().length > 0,
        }),
        ...tabSteps(),
      ];
    };

    const closeTab = (actions: MenuActions, id: string): MenuCommand =>
      command('tab-close', 'File', 'Close Tab', () => actions.closeTab(id));

    const tabSteps = (): MenuCommand[] =>
      (
        [
          ['tab-previous', 'Show Previous Tab', -1],
          ['tab-next', 'Show Next Tab', 1],
        ] as const
      ).map(([id, label, step]) =>
        command(
          id,
          'Documents',
          label,
          () => {
            const open = registry.tabIds();
            const at = open.indexOf(registry.shownTab() ?? '');
            registry.showTab(open[(at + step + open.length) % open.length]!);
          },
          { enabled: registry.tabIds().length > 1 },
        ),
      );

    return computed(() => {
      const actions = this.actions();
      if (!actions) return [];
      const active = registry.active();
      return [
        ...kinds.map((editor) =>
          command(`new:${editor.id}`, 'File', `New ${editor.label}`, () => {
            void documents.create(editor);
          }),
        ),
        ...(files.available ? [command('open', 'File', 'Open…', () => actions.open())] : []),
        ...(folders
          ? [command('open-folder', 'File', 'Open Folder…', () => folders.openFolder())]
          : []),
        ...formats.map((format) =>
          command(`import:${format.label}`, 'File', `Import ${format.label}…`, () => {
            void files.importFiles(format);
          }),
        ),
        ...recent
          .files()
          .map((file) =>
            command(`recent:${file.id}`, 'Recent', file.name, () => void files.openRecent(file)),
          ),
        ...history(active),
        ...(this.frame()?.() ?? []).map((own) =>
          command(own.id, 'View', own.label, () => own.run(), { enabled: own.enabled ?? true }),
        ),
        ...(active ? ofDocument(actions, active) : []),
        ...(registry.settingsShown() ? [closeTab(actions, SETTINGS_TAB_ID), ...tabSteps()] : []),
        ...(actions.settings
          ? [command('settings', 'View', 'Settings', () => actions.settings?.())]
          : []),
        command('shortcuts', 'Help', 'Keyboard Shortcuts', () => actions.help()),
      ];
    });
  }
}
