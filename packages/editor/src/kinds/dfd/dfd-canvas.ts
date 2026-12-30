import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  DATA_FLOW_CARD,
  DATA_FLOW_LEGEND,
  DATA_FLOW_MARKERS,
  type DataFlowDiagram,
  type DataFlowElement,
  type DataFlowElementType,
  dataFlowOutline,
  dataFlowSize,
  dataFlowTexts,
  layoutDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import type { Rect } from '@gravionlabs/cartouche-format';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasConnection, CanvasMove } from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { NestedCanvas } from '../nested-canvas';
import { RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import {
  addElementBeside,
  addNewElement,
  DFD_NESTING,
  removeElements,
  renameElement,
} from './dfd-changes';
import { DFD_CLIPBOARD } from './dfd-clipboard';
import { legendRowsOf } from './dfd-legend';
import { ADD_BESIDE, DUPLICATE, MOVE_SELECTION } from './dfd-shortcuts';
import { elementName, onOneLine, TYPE_TEXTS } from './dfd-texts';

/** What a card and the frame of a boundary show. */
interface Content {
  readonly type: DataFlowElementType;
  /** Only for an element with a color of its own. */
  readonly accent: string | undefined;
  /** The rows as the SVG wraps them. */
  readonly name: string;
  readonly description: string;
  /** As it is typed, without the wrapping. */
  readonly rawName: string;
  /** What is filled, and what has a line, as paths. */
  readonly body: string;
  readonly lines: string;
  /** A boundary is no end of a flow. */
  readonly unconnectable: boolean;
}

/**
 * The canvas of a data flow diagram: external entities, processes and stores as cards, trust
 * boundaries as frames that move what they hold, and the flows, with those that cross a boundary
 * marked as in the SVG. A drag moves an element and leaves it in its boundary.
 */
@Component({
  selector: 'cx-dfd-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    NgTemplateOutlet,
    RelationLegend,
    RenameField,
  ],
  templateUrl: './dfd-canvas.html',
  styleUrls: ['../nested-canvas.css', './dfd-canvas.css'],
  // The styles reach the elements f-flow draws.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'nested.onKey($event)',
    '(document:copy)': 'nested.clipboard.onCopy($event)',
    '(document:cut)': 'nested.clipboard.onCut($event)',
    '(document:paste)': 'nested.clipboard.onPaste($event)',
  },
})
export class DfdCanvas {
  private readonly store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly legend = viewChild(RelationLegend);

  protected readonly card = DATA_FLOW_CARD;
  protected readonly markers = DATA_FLOW_MARKERS;
  protected readonly legendTitle = DATA_FLOW_LEGEND.title;
  protected readonly legendSample = DATA_FLOW_LEGEND.swatch;

  private readonly layout = computed(() => layoutDataFlowDiagram(this.store.model()));

  protected readonly nested = new NestedCanvas<DataFlowDiagram, DataFlowElement, Content>({
    store: this.store,
    selection: inject(Selection),
    canvas: () => this.canvas(),
    kind: DFD_NESTING,
    drawing: {
      content: (element, _holds, rect) => contentOf(element, rect),
      labelOf: (element) => `${TYPE_TEXTS[element.type]} ${elementName(element)}`,
      headHeight: (element) => dataFlowSize(element, true).height,
      isGroup: ({ type }) => type === 'boundary',
      inside: 'elements',
    },
    rects: () => this.layout().elements,
    clipboard: DFD_CLIPBOARD,
    shortcuts: { addBeside: ADD_BESIDE, moveSelection: MOVE_SELECTION, duplicate: DUPLICATE },
    rename: renameElement,
    remove: removeElements,
    addBeside: addElementBeside,
  });

  /** The flows as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { routes, labels, crossings } = this.layout();
    const { elements, flows } = this.store.model();
    const names = new Map(elements.map((e) => [e.id, elementName(e)]));
    return flows.flatMap(({ id, from, to, text, protocol }) => {
      const path = routes.get(id);
      if (!path) return [];
      const crossed = (crossings.get(id) ?? []).map(elementName);
      const across = crossed.length
        ? ` across the trust ${crossed.length === 1 ? 'boundary' : 'boundaries'} ${crossed.join(' and ')}`
        : '';
      return {
        id,
        sourceId: from,
        targetId: to,
        path,
        fixedEnds: true,
        ...(crossed.length
          ? { stroke: 'thick' as const, endMarker: 'crossing' }
          : { endMarker: 'arrow' }),
        label: onOneLine(
          [`Flow from ${names.get(from)} to ${names.get(to)}${across}`, text, protocol]
            .filter(Boolean)
            .join(', '),
        ),
        texts: labels
          .filter(({ linkId }) => linkId === id)
          .map(({ text: rows, x, y }) => ({ key: 'label', text: rows, position: { x, y } })),
      };
    });
  });

  /** The entries of the legend of the SVG, with its samples. */
  protected readonly legendRows = computed(() => legendRowsOf(this.layout().legend));

  /** Without the place of the pointer, which would put the elements into the boundary there. */
  protected onMoved(moves: readonly CanvasMove[]): void {
    this.nested.onMoved(moves.map(({ id, position }) => ({ id, position })));
  }

  protected addProcess(): void {
    this.nested.addFirst((diagram) => addNewElement(diagram));
  }
}

function contentOf(element: DataFlowElement, { width, height }: Rect): Content {
  const { name, description } = dataFlowTexts(element);
  return {
    type: element.type,
    accent: element.color === undefined ? undefined : accentOf(element.color),
    name: name.join('\n'),
    description: description.join('\n'),
    rawName: element.name,
    ...dataFlowOutline(element.type, { x: 0, y: 0, width, height }),
    unconnectable: element.type === 'boundary',
  };
}
