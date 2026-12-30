import { inject, Injectable } from '@angular/core';
import { layoutMindMap, type MindMap, nodeLines } from '@gravionlabs/cartouche-mindmap';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { announcer } from '../diagram-keys';
import { findTopic, neighbourOf, removeTopics, topicCount } from './mindmap-changes';

/**
 * Deleting topics, which the canvas and the command of the toolbar share, and what they tell a
 * screen reader. One per document.
 */
@Injectable()
export class MindMapSpeech {
  private readonly store = inject<DocumentStore<MindMap>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly spoken = announcer();

  readonly announcement = this.spoken.announcement;

  announce(message: string): void {
    this.spoken.announce(message);
  }

  /** The name of a topic as it is told: in one line. */
  nameOf(id: string): string {
    return nodeLines(findTopic(this.store.model(), id)?.text ?? '').join(' ');
  }

  /** Removes the topics with their branches and selects a neighbour. */
  remove(ids: readonly string[]): void {
    const before = this.store.model();
    const after = removeTopics(before, ids);
    if (after === before) {
      if (!this.store.locked() && ids.includes(before.root.id)) {
        this.announce('The central topic cannot be deleted');
      }
      return;
    }
    const next = neighbourOf(before, layoutMindMap(before).elements, ids)!;
    const count = topicCount(before) - topicCount(after);
    const first = ids.find((id) => id !== before.root.id && findTopic(before, id))!;
    const name = this.nameOf(first);
    this.store.apply(() => after);
    if (this.store.model() === before) return;
    this.selection.set([next]);
    const removed =
      count === 1
        ? `Removed ${name}`
        : ids.length === 1
          ? `Removed ${name} and ${count - 1} below it`
          : `Removed ${count} topics`;
    this.announce(`${removed}. ${this.nameOf(next)} selected.`);
  }
}
