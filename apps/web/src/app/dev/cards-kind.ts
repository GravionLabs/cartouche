import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type DiagramEditorKind, DocumentStore } from '@gravionlabs/cartouche-editor';
import { Canvas, CanvasNodeTemplate } from '@gravionlabs/cartouche-editor/canvas';
import { loadStylesheet } from '../load-stylesheet';
import { createCards } from './cards';

/** The model of the development page: how many cards it shows. */
export interface Cards {
  readonly count: number;
}

@Component({
  selector: 'app-cards-canvas',
  imports: [Canvas, CanvasNodeTemplate],
  templateUrl: './cards-canvas.html',
  styleUrl: './cards-canvas.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardsCanvas {
  private readonly store = inject<DocumentStore<Cards>>(DocumentStore);
  protected readonly diagram = computed(() => createCards(this.store.model().count));
}

@Component({
  selector: 'app-cards-inspector',
  template: '<p>{{ store.model().count }} cards</p>',
  styles: 'p { margin: var(--h-space-4); }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardsInspector {
  protected readonly store = inject<DocumentStore<Cards>>(DocumentStore);
}

/**
 * A kind that only the development page opens, so that it shows the frame of the editor around a
 * sample. It is not registered, so nobody can make or read such a document.
 */
export const cardsEditor: DiagramEditorKind<Cards> = {
  id: 'dev-cards',
  label: 'card sample',
  filePatterns: [],
  load: () =>
    loadStylesheet('canvas.css').then(() => ({
      kind: {
        id: 'dev-cards',
        label: 'card sample',
        filePatterns: [],
        create: () => ({ count: 0 }),
        parse: (text) => ({ model: { count: Number(text) }, notes: [] }),
        serialize: ({ count }) => String(count),
        validate: () => [],
        layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
        pathOf: () => undefined,
        elementAt: () => undefined,
        svg: () => '<svg/>',
        exporters: [],
      },
      canvas: CardsCanvas,
      inspector: CardsInspector,
      providers: [],
    })),
};
