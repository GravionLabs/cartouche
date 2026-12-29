import { inject, Injectable } from '@angular/core';
import type { Flowchart, FlowchartShape } from '@gravionlabs/cartouche-flowchart';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { announcer } from '../diagram-keys';
import { addNewNode, removeElements } from './flowchart-changes';
import { nodeName } from './flowchart-texts';

/**
 * Adding and deleting, which the canvas and the commands of the toolbar share, and what they tell a
 * screen reader. One per document.
 */
@Injectable()
export class FlowchartSpeech {
  private readonly store = inject<DocumentStore<Flowchart>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly spoken = announcer();

  readonly announcement = this.spoken.announcement;

  announce(message: string): void {
    this.spoken.announce(message);
  }

  /** Adds a node and selects it; its id, or nothing when the document takes no change. */
  add(shape: FlowchartShape): string | undefined {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewNode(model, shape);
      added = result.id;
      return result.diagram;
    });
    const node = this.store.model().nodes.find((n) => n.id === added);
    if (!node) return undefined;
    this.selection.set([node.id]);
    this.announce(`${nodeName(node)} added`);
    return node.id;
  }

  /** Removes nodes and lines; nothing is selected then. */
  remove(ids: readonly string[]): void {
    const before = this.store.model();
    this.store.apply((model) => removeElements(model, ids));
    const after = this.store.model();
    if (after === before) return;
    this.selection.clear();
    const nodes = before.nodes.filter((n) => !after.nodes.some(({ id }) => id === n.id));
    const lines = before.lines.length - after.lines.length;
    const [first, ...more] = nodes;
    this.announce(
      !first
        ? lines === 1
          ? 'Line removed'
          : `${lines} lines removed`
        : more.length > 0
          ? `${nodes.length} nodes removed`
          : `${nodeName(first)} removed`,
    );
  }
}
