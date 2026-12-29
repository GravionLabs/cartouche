// Making and taking apart groups of participants, for the toolbar, the context menu and the keys.
import { inject, Injectable, linkedSignal, signal } from '@angular/core';
import type { SequenceDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { groupSelection, groupsAmong, removeElements } from './edits';

@Injectable()
export class SequenceGroupActions {
  private readonly store = inject<DocumentStore<SequenceDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  /** Why the last group or fragment was not made; gone with the next selection or change. */
  readonly refusal = linkedSignal<unknown, string | undefined>({
    source: () => [this.selection.ids(), this.store.model()],
    computation: () => undefined,
  });

  /** The id of a new group whose name the canvas is to ask for. */
  readonly naming = signal<string | undefined>(undefined);

  /** Groups the selected participants, or says why it cannot. */
  group(): void {
    if (this.store.locked()) return;
    const result = groupSelection(this.store.model(), this.selection.ids());
    if ('refusal' in result) {
      this.refusal.set(result.refusal);
      return;
    }
    this.store.apply(() => result.diagram);
    this.selection.set([result.id]);
    this.naming.set(result.id);
  }

  /** Takes the selected groups apart; their participants stay. */
  ungroup(): void {
    if (this.store.locked()) return;
    const ids = groupsAmong(this.store.model(), this.selection.ids()).map(({ id }) => id);
    if (ids.length === 0) return;
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }
}
