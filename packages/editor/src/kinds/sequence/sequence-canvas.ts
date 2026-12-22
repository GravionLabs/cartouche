import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { Canvas } from '../../canvas/canvas';
import type { CanvasMove } from '../../canvas/canvas-model';
import { CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { dropNodes, removeElements } from './edits';
import { buildScene } from './scene';

/** The canvas of a sequence diagram: heads with their lifelines, and the messages between them. */
@Component({
  selector: 'cx-sequence-canvas',
  imports: [Canvas, CanvasNodeTemplate],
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

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => dropNodes(model, moves));
    this.drops.update((n) => n + 1);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }
}
