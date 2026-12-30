import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  DOCUMENT,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { HxMenu, type HxMenuItem } from '@gravionlabs/helix-ui';
import type { CanvasMenu, CanvasMenuActions, CanvasMenuRequest } from '../canvas/canvas-menu';
import { GridPreference } from '../canvas/grid-preference';
import { ViewMode } from '../canvas/view-mode';
import { DocumentRegistry } from '../documents/document-registry';
import { DocumentStore } from '../documents/document-store';
import type { AddPlace, CommandContribution } from '../documents/editor-kind';
import { Selection } from '../documents/view-state';
import { HOST } from '../host/host-token';
import { PictureCopier } from './copy-picture';

const SEPARATOR: HxMenuItem = { separator: true };

/**
 * The context menu of the canvas. Its entries are those of the document at the time it opens; what
 * would change the diagram is left out in view mode and while the document is locked.
 */
@Component({
  selector: 'cx-context-menu',
  imports: [HxMenu],
  template: `<hx-menu popup ariaLabel="Context menu" [model]="items()" (hidden)="onHidden()" />`,
  // The overlay is outside of the component.
  styles: `
    .hx-menu-overlay .hx-menu-list {
      max-height: calc(100vh - 16px);
      overflow-y: auto;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextMenu implements CanvasMenu {
  private readonly menu = viewChild.required(HxMenu);
  private readonly store = inject(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly viewMode = inject(ViewMode);
  private readonly registry = inject(DocumentRegistry);
  private readonly pictures = inject(PictureCopier);
  private readonly grid = inject(GridPreference);
  private readonly host = inject(HOST);
  private readonly document = inject(DOCUMENT);
  private readonly changes = inject(ChangeDetectorRef);
  protected readonly items = signal<HxMenuItem[]>([]);
  private request: CanvasMenuRequest | undefined;
  /** The openings so far: one that is still on its way gives way to a later one. */
  private openings = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.openings++);
  }

  async open(request: CanvasMenuRequest): Promise<void> {
    const opening = ++this.openings;
    this.menu().hide(false);
    const pastes = request.on === 'canvas' && !!request.actions.clipboard && !this.unchangeable();
    const paste = pastes ? await this.pasteable() : null;
    if (opening !== this.openings) return;
    this.request = request;
    this.items.set(
      request.on === 'element' ? this.ofElement(request) : this.ofCanvas(request, paste),
    );
    // The closed state is drawn first, or the overlay would neither move nor take the focus.
    this.changes.detectChanges();
    this.menu().showAt(request.point, request.returnFocus);
  }

  /** What was focused may be gone, as after "Delete": the diagram takes the focus then. */
  protected onHidden(): void {
    const canvas = this.request?.returnFocus;
    setTimeout(() => {
      const active = this.document.activeElement;
      if (active && active !== this.document.body) return;
      const flow = canvas?.isConnected
        ? canvas
        : this.document.querySelector<HTMLElement>('f-flow');
      flow?.focus({ preventScroll: true });
    });
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.store.locked();
  }

  /**
   * Whether the clipboard holds text, where it can be read without a question of the browser; `null`
   * where it cannot, and then there is no "Paste".
   */
  private async pasteable(): Promise<boolean | null> {
    const navigator = this.document.defaultView?.navigator;
    try {
      const name = 'clipboard-read' as PermissionName;
      const permission = await navigator!.permissions.query({ name });
      if (permission.state !== 'granted') return null;
      return (await navigator!.clipboard.readText()) !== '';
    } catch {
      return null;
    }
  }

  /** Runs after the menu has given the focus back, so that what takes it keeps it. */
  private entry(label: string, run: () => unknown, enabled = true): HxMenuItem {
    return { label, disabled: !enabled, command: () => queueMicrotask(run) };
  }

  private commands(): readonly CommandContribution[] {
    const open = this.registry.documents().find(({ store }) => store === this.store);
    return open?.commands.filter(({ group }) => group === 'edit') ?? [];
  }

  private command(command: CommandContribution, place?: AddPlace): HxMenuItem {
    const enabled = command.enabled?.() ?? true;
    const reason = enabled ? undefined : command.disabledReason?.();
    const label = reason === undefined ? command.label : `${command.label} (${reason})`;
    return this.entry(label, () => command.run(place), enabled);
  }

  private copyPicture(): HxMenuItem {
    const open = this.registry.documents().find(({ store }) => store === this.store);
    return this.entry(
      'Copy picture',
      () => void this.pictures.copyDocument(open!),
      this.pictures.available && !!open,
    );
  }

  private readonly write = (text: string) => this.host.copy({ text });

  /** Where the menu was opened. Asked as it opens: the view may move while it is open. */
  private placeOf({ canvas, actions, point }: CanvasMenuRequest): AddPlace {
    return {
      at: canvas.toCanvas(point.x, point.y),
      ...(this.grid.snap() ? { gap: this.grid.gap() } : {}),
      added: (id) => actions.nameAdded?.(id),
    };
  }

  /** The entries that add on the canvas or in a group, which put the element at the place. */
  private adding(commands: readonly CommandContribution[], place: AddPlace): HxMenuItem[] {
    return commands
      .filter((command) => command.id !== 'delete')
      .map((command) => this.command(command, place));
  }

  private ofElement(request: CanvasMenuRequest): HxMenuItem[] {
    const { canvas, actions, point, inGroup } = request;
    const { clipboard } = actions;
    const [id, ...more] = this.selection.ids();
    const copies = clipboard?.canCopy() ?? false;
    const zoom = this.entry('Zoom to selection', () => canvas.fitSelection(), id !== undefined);
    const copy = clipboard
      ? [this.entry('Copy', () => void clipboard.copyWith(this.write), copies)]
      : [];
    if (this.unchangeable()) {
      return [...copy, ...(clipboard ? [SEPARATOR] : []), zoom, this.copyPicture()];
    }
    const commands = this.commands();
    const remove = commands.find((command) => command.id === 'delete');
    const renames = id !== undefined && more.length === 0 && actions.canRename(id);
    const place = this.placeOf(request);
    const into =
      inGroup && actions.nameAdded
        ? this.adding(
            commands.filter(({ onSelection }) => !onSelection),
            place,
          )
        : [];
    return [
      this.entry('Rename', () => actions.rename(id!), renames),
      ...(actions.entries?.(this.selection.ids()) ?? []).map((own) =>
        this.entry(own.label, () => own.run(point)),
      ),
      ...commands
        .filter((command) => command.onSelection)
        .map((command) => this.command(command, command.onSelection === 'too' ? place : undefined)),
      ...(into.length > 0 ? [SEPARATOR, ...into] : []),
      SEPARATOR,
      ...(clipboard
        ? [
            this.entry('Cut', () => void clipboard.cutWith(this.write), copies),
            ...copy,
            this.entry('Duplicate', () => clipboard.duplicate(), copies),
          ]
        : []),
      ...(remove ? [this.command(remove)] : []),
      SEPARATOR,
      zoom,
      this.copyPicture(),
    ];
  }

  private ofCanvas(request: CanvasMenuRequest, paste: boolean | null): HxMenuItem[] {
    const { canvas, actions } = request;
    const ids = [...canvas.places().keys()];
    const add = this.unchangeable()
      ? []
      : this.adding(
          this.commands().filter(({ onSelection }) => onSelection !== true),
          this.placeOf(request),
        );
    return [
      ...add,
      ...(add.length > 0 ? [SEPARATOR] : []),
      ...(paste === null ? [] : [this.entry('Paste', () => void this.paste(actions), paste)]),
      this.entry('Select all', () => this.selection.set(ids), ids.length > 0),
      this.entry('Fit', () => canvas.fit()),
      this.copyPicture(),
    ];
  }

  private async paste({ clipboard }: CanvasMenuActions): Promise<void> {
    try {
      clipboard!.pasteFrom(await this.document.defaultView!.navigator.clipboard.readText());
    } catch (error) {
      console.error(error);
      this.store.setNotice('Nothing was pasted. The clipboard could not be read.');
    }
  }
}
