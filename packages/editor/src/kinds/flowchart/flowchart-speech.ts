import { inject, Injectable } from '@angular/core';
import type { Flowchart, FlowchartShape } from '@gravionlabs/cartouche-flowchart';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { announcer } from '../diagram-keys';
import { addedUnder } from '../nested-changes';
import {
  FLOWCHART_NESTING,
  addNewNode,
  groupNodes,
  groupsAmong,
  removeElements,
  ungroupNodes,
} from './flowchart-changes';
import type { AddPlace } from '../../documents/editor-kind';
import { nodeName } from './flowchart-texts';

/**
 * Adding, grouping and deleting, which the canvas, the inspector and the commands of the toolbar
 * share, and what they tell a screen reader. One per document.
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
  add(shape: FlowchartShape, place?: AddPlace): string | undefined {
    let added: string | undefined;
    this.store.apply((model) => {
      const change = (on: typeof model) => addNewNode(on, shape);
      const result = place ? addedUnder(FLOWCHART_NESTING, model, place, change) : change(model);
      added = result.id;
      return result.diagram;
    });
    const node = this.store.model().nodes.find((n) => n.id === added);
    if (!node) return undefined;
    this.selection.set([node.id]);
    this.announce(`${nodeName(node)} added`);
    return node.id;
  }

  /** Puts the nodes among `ids` into a new group and selects it. */
  group(ids: readonly string[]): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = groupNodes(model, ids);
      added = result.id;
      return result.diagram;
    });
    const group = this.store.model().nodes.find((n) => n.id === added);
    if (!group) return;
    this.selection.set([group.id]);
    this.announce(`${nodeName(group)} added`);
  }

  /** Takes the groups among `ids` apart and selects what was in them. */
  ungroup(ids: readonly string[]): void {
    const before = this.store.model();
    this.store.apply((model) => ungroupNodes(model, ids));
    const after = this.store.model();
    if (after === before) return;
    const groups = groupsAmong(before, ids);
    const gone = new Set(groups.map(({ id }) => id));
    this.selection.set(
      before.nodes.filter((n) => !gone.has(n.id) && gone.has(n.parent ?? '')).map(({ id }) => id),
    );
    const [first, ...more] = groups;
    this.announce(
      more.length > 0 ? `${groups.length} groups taken apart` : `${nodeName(first!)} taken apart`,
    );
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
