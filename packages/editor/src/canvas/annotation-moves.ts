// How notes and frames move, by pointer and by key: a frame takes its elements along, and the places
// of the notes go into the document in one undo step with the moves the kind stores.
import { computed, signal } from '@angular/core';
import type { Rect } from '@gravionlabs/cartouche-format';
import { moveWithNotes } from '../documents/annotation-commands';
import type { DocumentStore } from '../documents/document-store';
import type { Selection } from '../documents/view-state';
import type { ArrowKey } from './annotation-steps';
import {
  type CanvasAnnotations,
  dragParents,
  framedElements,
  movesOf,
  NO_ANNOTATIONS,
} from './canvas-annotations';
import type { CanvasGroup, CanvasMove, CanvasNode, CanvasPoint } from './canvas-model';
import { snapped } from './snapped';

/** What it needs of the canvas. */
export interface MovingCanvas {
  readonly store: DocumentStore | null;
  readonly selection: Selection | null;
  annotations(): CanvasAnnotations;
  nodes(): readonly CanvasNode[];
  groups(): readonly CanvasGroup[];
  /** The nodes, groups, notes and frames as they are drawn. */
  boxes(): readonly {
    readonly id: string;
    readonly label?: string;
    readonly position: CanvasPoint;
  }[];
  places(): ReadonlyMap<string, Rect>;
  /** Nothing can be moved by key now: the document is read-only or an element is picked up. */
  heldStill(): boolean;
  /** The distance of the dots of the grid. */
  gap(): number;
  /** Hands on the moves of nodes and groups, which the kind stores. */
  report(moves: readonly CanvasMove[]): void;
  putBack(): void;
  reveal(rect: Rect): void;
  announce(text: string): void;
}

export class AnnotationMoves {
  constructor(private readonly canvas: MovingCanvas) {}

  /** By id, what a frame takes along; every frame is in it, one that stays without elements. */
  private readonly framed = computed(() => {
    const elements = this.notesAreFree() ? [...this.canvas.nodes(), ...this.canvas.groups()] : [];
    return framedElements(this.canvas.annotations(), elements);
  });
  private readonly noteIds = computed(
    () => new Set(this.canvas.annotations().notes.map(({ id }) => id)),
  );
  /** The parents f-flow is told while a pointer is down on an element, see {@link dragParents}. */
  private readonly dragged = signal<ReadonlyMap<string, string | null>>(new Map());

  isAnnotation(id: string): boolean {
    return this.noteIds().has(id) || this.framed().has(id);
  }

  /** Whether the id is that of a note or frame that cannot be moved. */
  isFixed(id: string): boolean {
    if (this.noteIds().has(id)) return !this.notesAreFree();
    return this.framed().get(id)?.length === 0;
  }

  /** The parent f-flow is told, which during a press may be another than that of the kind. */
  parentOf({ id, parentId }: CanvasNode | CanvasGroup): string | null | undefined {
    const during = this.dragged().get(id);
    return during === undefined ? parentId : during;
  }

  /**
   * Gives the nodes and groups the parents that a drag of `moving` needs, and returns the nodes and
   * groups that it moves.
   */
  press(moving: ReadonlySet<string>): readonly string[] {
    const framed = this.framed();
    this.dragged.set(dragParents(moving, this.canvas.nodes(), this.canvas.groups(), framed));
    const ids = new Set([...moving].flatMap((moved) => framed.get(moved) ?? [moved]));
    return [...ids].filter((moved) => !this.noteIds().has(moved));
  }

  /** The press is over, and the parents are those of the kind again. */
  release(): void {
    if (this.dragged().size > 0) this.dragged.set(new Map());
  }

  /** Moves what f-flow has moved by key. */
  byKey(moves: readonly CanvasMove[]): void {
    this.move(movesOf(moves, this.framed(), this.drawnAt()));
  }

  /** Moves what was dragged by `pressed` and let go `at` a point, onto the grid if it `snaps`. */
  drop(moves: readonly CanvasMove[], pressed: string, at: CanvasPoint, snaps: boolean): void {
    const all = movesOf(moves, this.framed(), this.drawnAt());
    // A frame has a margin around its elements, so one of these goes on the grid.
    const held = this.framed().get(pressed)?.[0] ?? pressed;
    const placed = snaps ? snapped(all, held, this.canvas.boxes(), this.canvas.gap()) : all;
    // f-flow has placed what was dragged; snapping may leave all of it where it was.
    if (!placed) this.canvas.putBack();
    // The pointer is on the note or the border of the frame, which says nothing of the elements.
    else if (this.isAnnotation(pressed)) this.move(placed);
    else this.move(placed.map((move) => ({ ...move, at })));
  }

  /**
   * Moves all that is selected by one step of the grid, when a note or frame is among it and can be
   * moved. Returns false when none is, and the kind moves its elements itself.
   */
  step(key: ArrowKey): boolean {
    const { store, selection } = this.canvas;
    const ids = selection?.ids() ?? [];
    if (!store || !this.notesAreFree() || !ids.some((id) => this.isAnnotation(id))) return false;
    if (this.canvas.heldStill()) return true;
    const direction = key.slice('Arrow'.length).toLowerCase();
    const step = this.canvas.gap() * (direction === 'left' || direction === 'up' ? -1 : 1);
    const across = direction === 'left' || direction === 'right';
    const drawn = this.drawnAt();
    const moves = ids.flatMap((id): CanvasMove[] => {
      const at = drawn.get(id);
      if (!at || this.isFixed(id)) return [];
      return [{ id, position: { x: at.x + (across ? step : 0), y: at.y + (across ? 0 : step) } }];
    });
    const before = store.model();
    this.byKey(moves);
    if (store.model() === before) return true;
    const places = this.canvas.places();
    const rects = moves.flatMap(({ id }) => places.get(id) ?? []);
    if (rects.length > 0) this.canvas.reveal(around(rects));
    const [first, ...more] = moves;
    const box = this.canvas.boxes().find(({ id }) => id === first!.id);
    const what = more.length > 0 ? `${moves.length} elements` : (box?.label ?? first!.id);
    this.canvas.announce(`${what} moved ${direction}`);
    return true;
  }

  /**
   * Stores the places of the notes and reports the other moves, in one undo step. Notes and frames go
   * back to where the document has them if that changes nothing.
   */
  private move(moves: readonly CanvasMove[]): void {
    const { store } = this.canvas;
    const before = store?.model();
    const elements = moves.filter(({ id }) => !this.noteIds().has(id));
    const report = () => {
      if (elements.length > 0) this.canvas.report(elements);
    };
    const drawn = this.drawnAt();
    // One that was only picked up and put down gets no position.
    const notes = moves.filter(({ id, position }) => {
      const from = this.noteIds().has(id) && drawn.get(id);
      return (
        from &&
        (Math.round(position.x) !== Math.round(from.x) ||
          Math.round(position.y) !== Math.round(from.y))
      );
    });
    if (store && notes.length > 0 && this.notesAreFree()) moveWithNotes(store, notes, report);
    else report();
    if (store?.model() === before && this.canvas.annotations() !== NO_ANNOTATIONS) {
      this.canvas.putBack();
    }
  }

  /** By id, where the nodes, groups, notes and frames are drawn. */
  private drawnAt(): ReadonlyMap<string, CanvasPoint> {
    return new Map(this.canvas.boxes().map(({ id, position }) => [id, position]));
  }

  /** Whether notes, and elements with their frames, have positions of their own in this kind. */
  private notesAreFree(): boolean {
    const support = this.canvas.store?.kind.annotations;
    return !!support && !support.linkedNotesOnly;
  }
}

/** The smallest rectangle around all. */
function around(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x, y, width: right - x, height: bottom - y };
}
