// What keys and double clicks do with notes and frames: Enter and a double click go to the field of
// one, and arrows step to and from them.
import type { Rect } from '@gravionlabs/cartouche-format';
import type { Selection } from '../documents/view-state';
import { annotationStep, type ArrowKey, isArrow, stepToAnnotation } from './annotation-steps';
import { type CanvasAnnotations, NO_ANNOTATIONS } from './canvas-annotations';
import type { CanvasControls } from './canvas-controls';
import type { CanvasConnection, CanvasNode } from './canvas-model';

/** What it needs of the canvas. */
export interface AnnotationCanvas {
  readonly element: HTMLElement;
  readonly selection: Selection | null;
  readonly controls: CanvasControls | null;
  annotations(): CanvasAnnotations;
  nodes(): readonly CanvasNode[];
  connections(): readonly CanvasConnection[];
  places(): ReadonlyMap<string, Rect>;
  /** An element is picked up by key or a line is being drawn, so the keys are meant for that. */
  busy(): boolean;
  doubleClicked(): boolean;
}

export class AnnotationInput {
  constructor(private readonly canvas: AnnotationCanvas) {}

  /** Takes Enter or an arrow that is meant for a note or frame, and says whether it did. */
  key(event: KeyboardEvent): boolean {
    return this.enters(event) || this.steps(event);
  }

  /** As Enter, for a double click on a note or frame. */
  doubleClick(event: MouseEvent, id: string): void {
    // f-flow zooms in on a double click outside a node, as on a frame.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey || !this.canvas.doubleClicked()) return;
    this.edit(id);
  }

  /** Selects the nearest note or frame that way, if there is one, and says whether it did. */
  stepToAnnotation(key: ArrowKey): boolean {
    return this.step(key, stepToAnnotation);
  }

  /** Enter on a note or frame, or on the diagram with only one of them selected, goes to its field. */
  private enters(event: KeyboardEvent): boolean {
    const { key, target, repeat, altKey, ctrlKey, metaKey, shiftKey } = event;
    if (key !== 'Enter' || repeat || altKey || ctrlKey || metaKey || shiftKey) return false;
    const element = target as HTMLElement;
    if (!element.matches('f-flow, .f-node, .f-group')) return false;
    if (this.canvas.busy()) return false;
    const [only, ...more] = this.canvas.selection?.ids() ?? [];
    const id = element.matches('f-flow')
      ? more.length === 0
        ? only
        : undefined
      : element.dataset['cxId'];
    return id !== undefined && this.edit(id);
  }

  /** Selects the note or frame and asks for its field; whether `id` is one. */
  private edit(id: string): boolean {
    const { selection, controls } = this.canvas;
    const { frames, notes } = this.canvas.annotations();
    const found = frames.some((frame) => frame.id === id) || notes.some((note) => note.id === id);
    if (!found || !selection || !controls) return false;
    selection.set([id]);
    controls.wantField(id);
    return true;
  }

  /** Takes an arrow that leads to a frame, or away from a note or frame, instead of f-flow. */
  private steps(event: KeyboardEvent): boolean {
    const { key, target, altKey, ctrlKey, metaKey, shiftKey } = event;
    if (!isArrow(key) || altKey || ctrlKey || metaKey || shiftKey) return false;
    if (!(target as Element).matches('f-flow, .f-node, .f-group')) return false;
    if (this.canvas.busy()) return false;
    return this.step(key, annotationStep);
  }

  private step(key: ArrowKey, next: typeof annotationStep): boolean {
    const annotations = this.canvas.annotations();
    const { selection, element } = this.canvas;
    const [from, ...more] = selection?.ids() ?? [];
    if (annotations === NO_ANNOTATIONS || from === undefined || more.length > 0) return false;
    const [nodes, connections] = [this.canvas.nodes(), this.canvas.connections()];
    const places = this.canvas.places();
    const id = next(from, key, { nodes, connections, annotations, places });
    if (id === undefined) return false;
    selection!.set([id]);
    // As f-flow does: the focus is on the diagram, which names the element a screen reader is at.
    const flow = element.querySelector<HTMLElement>('f-flow')!;
    flow.focus({ preventScroll: true });
    const stop = flow.querySelector(`[data-cx-id="${CSS.escape(id)}"]`);
    if (stop?.id) flow.setAttribute('aria-activedescendant', stop.id);
    return true;
  }
}
