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
  // A box named `bad…` is an error, `odd…` a warning; a title `Draft` says something about all.
  validate: ({ title, boxes }) => [
    ...(title === 'Draft'
      ? [{ severity: 'info' as const, code: 'draft', message: 'Still a draft.' }]
      : []),
    ...boxes.flatMap((id) =>
      id.startsWith('bad') || id.startsWith('odd')
        ? [
            {
              severity: id.startsWith('bad') ? ('error' as const) : ('warning' as const),
              code: 'name',
              message: `The box "${id}" has a ${id.slice(0, 3)} name.`,
              elementId: id,
            },
          ]
        : [],
    ),
  ],
  layout: ({ boxes }) => ({
    bounds: { x: 0, y: 0, width: boxes.length * 200, height: 50 },
    elements: new Map(boxes.map((id, i) => [id, { x: i * 200, y: 0, width: 100, height: 50 }])),
  }),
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
