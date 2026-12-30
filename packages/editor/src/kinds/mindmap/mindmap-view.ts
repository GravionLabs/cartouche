import { computed, inject, Injectable } from '@angular/core';
import { layoutMindMap, type MindMap } from '@gravionlabs/cartouche-mindmap';
import { DocumentStore } from '../../documents/document-store';
import { FoldedBranches } from '../../documents/view-state';
import { ancestorsOf } from './mindmap-changes';

/** The mind map as its canvas draws it, without what is folded away. One per document. */
@Injectable()
export class MindMapView {
  private readonly store = inject<DocumentStore<MindMap>>(DocumentStore);
  private readonly folded = inject(FoldedBranches);

  readonly layout = computed(() => layoutMindMap(this.store.model(), this.folded.ids()));

  /** Unfolds what hides any of these nodes, or what these notes and frames are of. */
  show(ids: readonly string[]): void {
    const model = this.store.model();
    const named = (this.store.kind.annotations?.list(model) ?? []).flatMap((annotation) => {
      if (!ids.includes(annotation.id)) return [];
      if (annotation.type === 'frame') return annotation.around;
      return annotation.to === undefined ? [] : [annotation.to];
    });
    this.folded.unfold([...ids, ...named].flatMap((id) => ancestorsOf(model, id)));
  }
}
