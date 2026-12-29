// What the context menu of the canvas needs, and how it is loaded.
import { InjectionToken, type Type, type ViewContainerRef } from '@angular/core';
import { loadChunk } from '../documents/load-reader';
import type { Canvas } from './canvas';
import type { CanvasPoint } from './canvas-model';

/** The clipboard of a kind, as the menu uses it. */
export interface MenuClipboard {
  /** Whether the selection holds something to copy. */
  canCopy(): boolean;
  copyWith(write: (text: string) => Promise<void>): Promise<void>;
  cutWith(write: (text: string) => Promise<void>): Promise<void>;
  duplicate(): void;
  pasteFrom(text: string): void;
}

/** An entry of the context menu that only the kind knows. */
export interface CanvasMenuEntry {
  readonly label: string;
  /** `point` is where the menu was opened, in the window. */
  run(point: CanvasPoint): void;
}

/** What the canvas of a kind gives the context menu. */
export interface CanvasMenuActions {
  /** Left out by a kind that copies nothing: the menu has no entries of the clipboard then. */
  readonly clipboard?: MenuClipboard;
  /** Whether the element with this id has a name or text that can be edited on the canvas. */
  canRename(id: string): boolean;
  rename(id: string): void;
  /**
   * Names an element that a command has just added at the menu, as part of adding it; nothing for
   * one without a name. Given by the kinds whose elements have free positions: the menu of a group
   * then has the entries that add, too.
   */
  readonly nameAdded?: (id: string) => void;
  /** The entries of the kind for the selected elements, left out where nothing may be changed. */
  readonly entries?: (ids: readonly string[]) => readonly CanvasMenuEntry[];
}

/** One opening of the menu. */
export interface CanvasMenuRequest {
  readonly canvas: Canvas;
  readonly actions: CanvasMenuActions;
  /** For an element, which is selected by now, or for the empty canvas. */
  readonly on: 'element' | 'canvas';
  /** The element is a group, and the pointer is on it: what is added there goes inside. */
  readonly inGroup?: boolean;
  /** In the window. */
  readonly point: CanvasPoint;
  /** Gets the focus back when the menu closes. */
  readonly returnFocus: HTMLElement;
}

export interface CanvasMenu {
  open(request: CanvasMenuRequest): Promise<void>;
}

/** The menu of one canvas, loaded and created in `slot` when it is first asked for. */
export class LazyCanvasMenu {
  private part: Promise<CanvasMenu> | undefined;

  constructor(
    private readonly load: () => Promise<Type<CanvasMenu>>,
    private readonly slot: () => ViewContainerRef,
  ) {}

  /** `request` is asked once the menu is there: none where the canvas is gone by then. */
  open(request: () => CanvasMenuRequest | undefined, failed: () => void): void {
    this.part ??= loadChunk(this.load).then(
      (component) => this.slot().createComponent(component).instance,
    );
    void this.part.then(
      (menu) => {
        const asked = request();
        return asked && menu.open(asked);
      },
      (error: unknown) => {
        console.error(error);
        // The next time it is tried again.
        this.part = undefined;
        failed();
      },
    );
  }
}

/** Loads the menu, a chunk of its own. A token, so that tests can let it fail. */
export const CONTEXT_MENU = new InjectionToken<() => Promise<Type<CanvasMenu>>>('ContextMenu', {
  providedIn: 'root',
  factory: () => () => import('../shell/context-menu').then((m) => m.ContextMenu),
});
