// What the canvases of the kinds with elements inside others have in common: the clipboard, renaming,
// the keys, moving the selection, dragging into another element, adding where a line is let go, and
// the boxes to draw. A kind says what only it knows, and makes the object with it.
import { computed, DOCUMENT, ElementRef, inject, type Signal, signal } from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';
import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-uml';
import type { Canvas } from '../canvas/canvas';
import type { CanvasDrag, CanvasGroup, CanvasMove, CanvasNode } from '../canvas/canvas-model';
import { GridPreference } from '../canvas/grid-preference';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import type { Shortcut } from '../shortcuts/shortcuts';
import {
  type clipboardOf,
  cutFrom,
  DiagramClipboard,
  type NamedDiagram,
} from './diagram-clipboard';
import { announcer, onDiagramKeys } from './diagram-keys';
import { moveSelection } from './move-selection';
import {
  droppedElements,
  markedTarget,
  movedInDiagram,
  type NestedElement,
  type NestedKind,
} from './nested-changes';
import { NextOnLine, type NextOnLineKind } from './next-on-line';
import { RenameInPlace } from './rename-in-place';

/** How a kind draws its elements; `C` is what its template shows of one. */
export interface NestedDrawing<E extends NestedElement, C extends object> {
  /** `holds` is whether others lie in the element, `rect` where it is drawn. */
  content(element: E, holds: boolean, rect: Rect): C;
  /** The name for screen readers. */
  labelOf(element: E): string;
  /** The height of the heading of a group, above what lies inside. */
  headHeight(element: E): number;
  /** Whether the element is a group; without it, one that others lie in. */
  isGroup?(element: E): boolean;
  /** What a screen reader is told lies in a group, e.g. `elements`. */
  readonly inside: string;
}

interface BoxSize {
  readonly width: number;
  readonly height: number;
}

export type NestedNode<C extends object> = CanvasNode & C & BoxSize;

export type NestedGroup<C extends object> = CanvasGroup &
  C &
  BoxSize & {
    readonly headHeight: number;
    /** Whether elements lie in it. */
    readonly holds: boolean;
  };

/**
 * The nodes and groups of the elements; `rects` is where they are drawn. The outer groups come
 * first, so that what lies in them is on top.
 */
export function nestedBoxes<E extends NestedElement, C extends object>(
  elements: readonly E[],
  rects: ReadonlyMap<string, Rect>,
  drawing: NestedDrawing<E, C>,
): {
  readonly nodes: readonly NestedNode<C>[];
  readonly groups: readonly NestedGroup<C>[];
} {
  const nesting = nestingOf(elements);
  const nodes: NestedNode<C>[] = [];
  const groups: { readonly group: NestedGroup<C>; readonly depth: number }[] = [];
  for (const element of elements) {
    const { id } = element;
    const rect = rects.get(id)!;
    const { x, y, width, height } = rect;
    const holds = nesting.childrenOf.has(id);
    const label = drawing.labelOf(element);
    const box = {
      ...drawing.content(element, holds, rect),
      id,
      position: { x, y },
      parentId: nesting.parentOf.get(id),
      width,
      height,
    };
    if (!(drawing.isGroup?.(element) ?? holds)) {
      nodes.push({ ...box, label });
      continue;
    }
    const group = {
      ...box,
      size: { width, height },
      label: holds ? `${label}, with ${drawing.inside} inside` : label,
      headHeight: drawing.headHeight(element),
      holds,
    };
    groups.push({ group, depth: ancestorsOf(nesting, id).length });
  }
  groups.sort((a, b) => a.depth - b.depth);
  return { nodes, groups: groups.map(({ group }) => group) };
}

/** A diagram with a new element; without an id when none was added. */
type Added<D> = { diagram: D; id?: string };

/** What a kind gives its canvas. */
export interface NestedCanvasOptions<
  D extends NamedDiagram,
  E extends NestedElement,
  C extends object,
> {
  readonly store: DocumentStore<D>;
  readonly selection: Selection;
  canvas(): Canvas;
  readonly kind: NestedKind<D, E>;
  readonly drawing: NestedDrawing<E, C>;
  /** Where the elements of the document are drawn. */
  rects(): ReadonlyMap<string, Rect>;
  readonly clipboard: ReturnType<typeof clipboardOf<D>>;
  readonly shortcuts: {
    readonly addBeside: Shortcut;
    readonly moveSelection: Shortcut;
    readonly duplicate: Shortcut;
  };
  /** The diagram itself when the name is not taken. */
  rename(diagram: D, id: string, name: string): D;
  /** Removes elements and relations. */
  remove(diagram: D, ids: readonly string[]): D;
  addBeside(diagram: D, beside: string): Added<D>;
  /**
   * Whether Escape in the name of an element that was just added takes it back, with all that was
   * added with it; without it, the element stays.
   */
  takesBack?(diagram: D, id: string): boolean;
  /** What is told of the element that was added so; without it, that it was added beside. */
  told?(name: string, other: string, beside: string): string;
  /** A second key that adds, which asks for the type. */
  readonly choose?: { readonly shortcut: Shortcut; run(): void };
  /** What the key that adds does in an empty diagram, for a kind with a start. */
  addStart?(): void;
  /**
   * What the key that adds does for a kind that adds the next element itself; false where nothing
   * follows the selection, and the element is added beside it.
   */
  addNext?(): boolean;
}

/**
 * Made in a field of the canvas component, which gives it the element and the time to listen for
 * keys before the canvas inside does.
 */
export class NestedCanvas<D extends NamedDiagram, E extends NestedElement, C extends object> {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly grid = inject(GridPreference);

  /** What a screen reader is told; the canvas says itself what is selected. */
  private readonly spoken = announcer();
  readonly announcement = this.spoken.announcement;

  private readonly marked = signal<string | undefined>(undefined);
  /** The element that would take what is being dragged, which is marked. */
  readonly target = this.marked.asReadonly();

  readonly renaming: RenameInPlace<D>;
  readonly clipboard: DiagramClipboard;
  /** What the context menu of the canvas does. */
  readonly menu: {
    readonly clipboard: DiagramClipboard;
    readonly canRename: (id: string) => boolean;
    readonly rename: (id: string) => void;
    readonly nameAdded: (id: string) => void;
  };

  private readonly boxes = computed(() =>
    nestedBoxes(this.of.kind.elements(this.of.store.model()), this.of.rects(), this.of.drawing),
  );
  readonly nodes: Signal<readonly NestedNode<C>[]> = computed(() => this.boxes().nodes);
  readonly groups: Signal<readonly NestedGroup<C>[]> = computed(() => this.boxes().groups);
  readonly empty = computed(() => this.of.kind.elements(this.of.store.model()).length === 0);

  constructor(private readonly of: NestedCanvasOptions<D, E, C>) {
    const { store, selection, kind, shortcuts } = of;
    const announce = (message: string) => this.announce(message);

    this.renaming = new RenameInPlace<D>({
      store,
      selection,
      canvas: () => of.canvas(),
      announce,
      has: (id) => this.elementOf(id) !== undefined,
      nameOf: (id) => {
        const element = this.elementOf(id);
        return element ? kind.nameOf(element) : '';
      },
      areaOf: (id) => of.rects().get(id)!,
      rename: (diagram, id, name) => of.rename(diagram, id, name),
      ...(of.takesBack && {
        drops: (id: string) => of.takesBack!(store.model(), id),
        drop: () => {
          selection.clear();
          store.discard();
          announce('Nothing added');
        },
      }),
    });

    this.clipboard = new DiagramClipboard({
      document: inject(DOCUMENT),
      element: this.element,
      locked: () => store.locked(),
      busy: () => of.canvas().connecting(),
      copy: () => of.clipboard.copyText(store.model(), selection.ids()),
      cut: (copied) => {
        cutFrom(store, copied, (diagram) => of.remove(diagram, copied.ids));
        selection.clear();
      },
      paste: (text) => of.clipboard.pasteText(store, text, of.canvas().viewMiddle()),
      duplicate: () => {
        this.renaming.forgetAdded();
        return of.clipboard.duplicate(store, selection.ids());
      },
      show: ({ ids, area }) => {
        selection.set(ids);
        of.canvas().revealWhenDrawn(area, true);
      },
      announce,
    });

    this.menu = {
      clipboard: this.clipboard,
      canRename: (id) => this.renaming.can(id),
      rename: (id) => this.renaming.start(id),
      nameAdded: (id) => this.renaming.nameIfNamed(id),
    };

    onDiagramKeys(
      [shortcuts.addBeside, shortcuts.moveSelection, ...(of.choose ? [of.choose.shortcut] : [])],
      () => of.canvas().connecting(),
      (shortcut, event) => {
        if (shortcut === shortcuts.moveSelection) this.moveSelected(event.key);
        else if (shortcut === of.choose?.shortcut) of.choose.run();
        else if (of.addStart && this.empty()) of.addStart();
        else if (!of.addNext?.()) {
          this.renaming.addBeside(
            (diagram, beside) => of.addBeside(diagram, beside),
            of.told && ((name, other, beside) => of.told!(name, other, beside)),
          );
        }
      },
    );
  }

  announce(message: string): void {
    this.spoken.announce(message);
  }

  /** For a field of the canvas component: what a line let go on the empty canvas adds. */
  nextOnLine<T extends string, K extends string>(
    next: NextOnLineKind<D, E, T, K>,
  ): NextOnLine<D, E, T, K> {
    const { store, selection } = this.of;
    return new NextOnLine<D, E, T, K>({
      ...next,
      store,
      selection,
      canvas: () => this.of.canvas(),
      announce: (message) => this.announce(message),
      name: (id, _relationId, told) => {
        this.renaming.nameAdded(id);
        this.announce(`${told}. Type its name, then press Enter.`);
      },
    });
  }

  elementOf(id: string): E | undefined {
    return this.of.kind.elements(this.of.store.model()).find((element) => element.id === id);
  }

  /** For keys on the document: renaming and duplicating. */
  onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.clipboard.onDuplicate(event, this.of.shortcuts.duplicate);
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    const { store, selection, kind } = this.of;
    moveSelection(key, this.grid.gap(), {
      store,
      ids: selection.ids(),
      elements: kind.elements,
      rects: kind.rects,
      move: (diagram, moves) => ({
        diagram: movedInDiagram(kind, diagram, moves),
      }),
      nameOf: kind.nameOf,
      things: 'elements',
      reveal: (rect) => this.of.canvas().reveal(rect, false),
      announce: (message) => this.announce(message),
    });
  }

  onDraggedOver(drag: CanvasDrag | undefined): void {
    const { store, kind } = this.of;
    this.marked.set(drag && !store.locked() ? markedTarget(kind, store.model(), drag) : undefined);
  }

  onMoved(moves: readonly CanvasMove[]): void {
    const { store, kind } = this.of;
    let message: string | undefined;
    store.apply((diagram) => {
      const dropped = droppedElements(kind, diagram, moves);
      message = dropped.message;
      return dropped.diagram;
    });
    if (message && !store.locked()) this.announce(message);
  }

  /** Removes elements and relations; nothing is selected then. */
  remove(ids: readonly string[]): void {
    this.of.store.apply((diagram) => this.of.remove(diagram, ids));
    this.of.selection.clear();
  }

  /** For a button or the key of an empty diagram: adds an element, selects it and shows it. */
  addFirst(add: (diagram: D) => Added<D>): void {
    let added: string | undefined;
    this.of.store.apply((diagram) => {
      const result = add(diagram);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.of.selection.set([added]);
    this.of.canvas().fitWhenDrawn();
    // The button that had the focus is gone.
    this.element.querySelector<HTMLElement>('f-flow')?.focus();
  }
}
