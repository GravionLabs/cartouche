// A kind of diagram that exists only in the tests: boxes in a row, without UML.
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injectable,
} from '@angular/core';
import { DiagramFormatError, type DiagramKind } from '@gravionlabs/cartouche-format';
import { Canvas } from '../canvas/canvas';
import { DocumentStore } from './document-store';
import type { DiagramEditorKind } from './editor-kind';
import { Selection } from './view-state';

export interface Boxes {
  readonly title: string;
  readonly boxes: readonly string[];
}

export const boxKind: DiagramKind<Boxes> = {
  id: 'boxes',
  label: 'box diagram',
  filePatterns: ['*.boxes'],
  create: (title) => ({ title, boxes: ['a', 'b'] }),
  parse: (text) => {
    const [title, ...boxes] = text.split('\n');
    if (!title) throw new DiagramFormatError('The title is missing.');
    return { model: { title, boxes }, notes: [] };
  },
  serialize: ({ title, boxes }) => [title, ...boxes].join('\n'),
  validate: () => [],
  layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
  pathOf: () => undefined,
  elementAt: () => undefined,
  svg: () => '<svg/>',
  exporters: [],
};

/** Stands for a provider of a kind that listens to something for as long as its document lives. */
@Injectable()
export class BoxListener {
  static alive = 0;

  constructor() {
    BoxListener.alive++;
    inject(DestroyRef).onDestroy(() => BoxListener.alive--);
  }
}

@Component({
  selector: 'cx-box-canvas',
  imports: [Canvas],
  template: '<cx-canvas [nodes]="nodes()" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoxCanvas {
  readonly store = inject<DocumentStore<Boxes>>(DocumentStore);
  readonly selection = inject(Selection);
  readonly listener = inject(BoxListener);
  protected readonly nodes = computed(() =>
    this.store.model().boxes.map((id, i) => ({ id, position: { x: i * 200, y: 0 } })),
  );
}

@Component({
  selector: 'cx-box-inspector',
  template: '<p>{{ store.name() }}</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoxInspector {
  protected readonly store = inject<DocumentStore<Boxes>>(DocumentStore);
}

export const boxEditor: DiagramEditorKind<Boxes> = {
  id: boxKind.id,
  label: boxKind.label,
  filePatterns: boxKind.filePatterns,
  load: async () => ({
    kind: boxKind,
    canvas: BoxCanvas,
    inspector: BoxInspector,
    providers: [BoxListener],
  }),
};

export const addBox =
  (id: string) =>
  (model: Boxes): Boxes => ({ ...model, boxes: [...model.boxes, id] });
