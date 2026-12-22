import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  FRAGMENT_KINDS,
  type FragmentKind,
  type SequenceDiagram,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasMove } from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import {
  addNoteAt,
  dropNodes,
  fragmentsOf,
  notePlace,
  removeElements,
  selectedItems,
  wrapSelection,
} from './edits';
import { buildScene } from './scene';

/** The canvas of a sequence diagram: frames, heads with their lifelines, messages and notes. */
@Component({
  selector: 'cx-sequence-canvas',
  imports: [Canvas, CanvasGroupTemplate, CanvasNodeTemplate, CoversCanvas, HxButton],
  templateUrl: './sequence-canvas.html',
  styleUrl: './sequence-canvas.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SequenceCanvas {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  /** Counts the drops, so that a node that changed nothing goes back to its place. */
  private readonly drops = signal(0);

  protected readonly scene = computed(() => {
    this.drops();
    return buildScene(this.store.model());
  });

  protected readonly fragmentKinds = FRAGMENT_KINDS;

  /** What can be done with the selection; absent when that is nothing. */
  protected readonly actions = computed(() => {
    const diagram = this.store.model();
    const ids = this.selection.ids();
    const offered = {
      wrap: selectedItems(diagram, ids).length > 0,
      dissolve: this.selectedFrames().length > 0,
      note: notePlace(diagram, ids) !== undefined,
    };
    return offered.wrap || offered.dissolve || offered.note ? offered : undefined;
  });

  /** Why the last fragment was not made; gone with the next selection or change. */
  protected readonly refusal = linkedSignal<unknown, string | undefined>({
    source: () => [this.selection.ids(), this.store.model()],
    computation: () => undefined,
  });

  private readonly selectedFrames = computed(() => {
    const ids = this.selection.ids();
    return fragmentsOf(this.store.model())
      .map(({ elementId }) => elementId)
      .filter((id) => ids.includes(id));
  });

  protected wrap(kind: FragmentKind): void {
    const result = wrapSelection(this.store.model(), this.selection.ids(), kind);
    if ('refusal' in result) {
      this.refusal.set(result.refusal);
      return;
    }
    this.store.apply(() => result.diagram);
    this.selection.set([result.id]);
  }

  protected dissolve(): void {
    const frames = this.selectedFrames();
    this.store.apply((model) => removeElements(model, frames));
    this.selection.clear();
  }

  protected addNote(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    this.store.apply((model) => addNoteAt(model, this.selection.ids(), input.value));
    input.value = '';
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => dropNodes(model, moves));
    this.drops.update((n) => n + 1);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }
}
