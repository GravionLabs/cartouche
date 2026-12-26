import { DestroyRef, DOCUMENT, effect, inject, signal, untracked } from '@angular/core';
import { CanvasControls } from '../canvas/canvas-controls';
import { DocumentRegistry, type OpenDocument } from '../documents/document-registry';
import { EDITOR_KINDS } from '../documents/editor-kind';
import type { MenuCommand, MenuGroup } from '../host/host';
import { HOST } from '../host/host-token';
import { KeyRuns } from '../shortcuts/key-runs';
import { isTextEntry, shortcutById } from '../shortcuts/shortcuts';
import { Selection } from '../documents/view-state';
import { HISTORY_EVENT } from '../source/code-editor';
import { PictureCopier } from './copy-picture';
import { DocumentFiles } from './document-files';
import { NewDocuments } from './file-actions';
import { RecentFiles } from './recent-files';

/** What only the frame of the editor can do. */
export interface MenuActions {
  open(): void;
  save(): void;
  saveAs(): void;
  closeTab(id: string): void;
  help(): void;
}

/**
 * Hands the commands of the editor to the native menu of the host, and again when what they do or
 * whether they can be done changes. To be called in an injection context.
 */
export function followWithMenu(actions: MenuActions): void {
  const host = inject(HOST);
  const registry = inject(DocumentRegistry);
  const kinds = inject(EDITOR_KINDS);
  const documents = inject(NewDocuments);
  const files = inject(DocumentFiles);
  const pictures = inject(PictureCopier);
  const recent = inject(RecentFiles);
  const runs = inject(KeyRuns);
  const page = inject(DOCUMENT);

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
      if (!page.querySelector('dialog[open]') && runs.claim(id, 'menu')) run();
    },
  });

  /** Undo or redo of the focused field: a code editor has its own history, others the page's. */
  const inField = (field: Element, id: 'undo' | 'redo') => {
    const asked = new CustomEvent(HISTORY_EVENT, { detail: id, bubbles: true, cancelable: true });
    if (field.dispatchEvent(asked)) page.execCommand(id);
  };

  // In a text field, undo and redo are those of the field. macOS hands their keys to a field only
  // through the menu, so they are possible there whatever the diagram has to undo.
  const typing = signal(false);
  const focused = () => typing.set(isTextEntry(page.activeElement));
  const events = ['focusin', 'focusout'] as const;
  // After `focusout` the next element has not got the focus yet.
  const later = () => queueMicrotask(focused);
  for (const event of events) page.addEventListener(event, later);
  inject(DestroyRef).onDestroy(() => {
    for (const event of events) page.removeEventListener(event, later);
  });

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
        { enabled: typing() || !!possible },
      );
    });

  const ofDocument = (active: OpenDocument): MenuCommand[] => {
    const canvas = active.injector.get(CanvasControls).canvas();
    const added = active.commands.map((own) =>
      command(own.id, own.group === 'edit' ? 'Edit' : 'View', own.label, () => own.run(), {
        enabled: own.enabled?.() ?? true,
        shortcut: shortcutById(own.id)?.keys[0] ?? own.shortcut,
      }),
    );
    const view = (id: string, label: string, run: () => void) =>
      command(id, 'View', label, run, { enabled: !!canvas });
    const tab = (id: string, label: string, step: number) =>
      command(
        id,
        'Documents',
        label,
        () => {
          const open = registry.documents();
          const at = open.findIndex((one) => one.id === registry.activeId());
          registry.activate(open[(at + step + open.length) % open.length]!.id);
        },
        { enabled: registry.documents().length > 1 },
      );
    return [
      ...(files.available
        ? [
            command('save', 'File', 'Save', () => actions.save()),
            command('save-as', 'File', 'Save As…', () => actions.saveAs()),
          ]
        : []),
      command('tab-close', 'File', 'Close Tab', () => actions.closeTab(active.id)),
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
      tab('tab-previous', 'Show Previous Tab', -1),
      tab('tab-next', 'Show Next Tab', 1),
    ];
  };

  effect(() => {
    const active = registry.active();
    const commands: MenuCommand[] = [
      ...kinds.map((editor) =>
        command(`new:${editor.id}`, 'File', `New ${editor.label}`, () => {
          void documents.create(editor);
        }),
      ),
      ...(files.available ? [command('open', 'File', 'Open…', () => actions.open())] : []),
      ...recent
        .files()
        .map((file) =>
          command(`recent:${file.id}`, 'Recent', file.name, () => void files.openRecent(file)),
        ),
      ...history(active),
      ...(active ? ofDocument(active) : []),
      command('shortcuts', 'Help', 'Keyboard Shortcuts', () => actions.help()),
    ];
    untracked(() => host.setCommands(commands));
  });
}
