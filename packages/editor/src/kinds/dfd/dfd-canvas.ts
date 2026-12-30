import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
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
import type {
  CanvasConnection,
  CanvasLink,
  CanvasMove,
  CanvasOpenLine,
  CanvasRelink,
} from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { LineInsert } from '../line-insert';
import { LineTextInPlace } from '../line-text-in-place';
import { NestedCanvas } from '../nested-canvas';
import { lineAhead, nextFrom } from '../next-element';
import { NextElementButton } from '../next-element-button';
import { type NextElement, NextElementMenu } from '../next-element-menu';
import { NextOnLine } from '../next-on-line';
import { RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import {
  addElementBeside,
  addNewElement,
  addNextElement,
  DFD_NESTING,
  DFD_NEXT,
  FLOW_END_TYPES,
  type FlowEndType,
  hasFlow,
  insertElement,
  moveFlowEnd,
  relate,
  removeElements,
  renameElement,
  setFlowText,
} from './dfd-changes';
import { DFD_CLIPBOARD } from './dfd-clipboard';
import { legendRowsOf } from './dfd-legend';
import { ADD_NEXT, CHOOSE_NEXT, DUPLICATE, EDIT_TEXT, MOVE_SELECTION } from './dfd-shortcuts';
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
 * marked as in the SVG. A drag moves an element and leaves it in its boundary. A line drawn between
 * two elements is a flow, whose text is typed at once; its ends can be moved. A line let go on the
 * empty canvas, the "+" of the selected element and the "+" of the selected flow add an element with
 * its flow; so do N, with a process, and Shift+N, which asks for the type. A boundary is no end of a
 * flow, so N adds another boundary beside it.
 */
@Component({
  selector: 'cx-dfd-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    NextElementButton,
    NextElementMenu,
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
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'nested.clipboard.onCopy($event)',
    '(document:cut)': 'nested.clipboard.onCut($event)',
    '(document:paste)': 'nested.clipboard.onPaste($event)',
  },
})
export class DfdCanvas {
  private readonly store = inject<DocumentStore<DataFlowDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly viewMode = inject(ViewMode);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required(Canvas);
  protected readonly legend = viewChild(RelationLegend);

  protected readonly card = DATA_FLOW_CARD;
  protected readonly markers = DATA_FLOW_MARKERS;
  protected readonly legendTitle = DATA_FLOW_LEGEND.title;
  protected readonly legendSample = DATA_FLOW_LEGEND.swatch;

  protected readonly layout = computed(() => layoutDataFlowDiagram(this.store.model()));

  protected readonly nested = new NestedCanvas<DataFlowDiagram, DataFlowElement, Content>({
    store: this.store,
    selection: this.selection,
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
    shortcuts: { addBeside: ADD_NEXT, moveSelection: MOVE_SELECTION, duplicate: DUPLICATE },
    rename: renameElement,
    remove: removeElements,
    addBeside: addElementBeside,
    // An element that came with a flow goes with it.
    takesBack: hasFlow,
    choose: { shortcut: CHOOSE_NEXT, run: () => this.chooseNext() },
    addStart: () => this.addProcess(),
    addNext: () => this.addProcessAfter(),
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
      const across = acrossOf(crossed);
      return {
        id,
        sourceId: from,
        targetId: to,
        path,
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

  /** The text of a flow, edited on its line. */
  protected readonly labeling = new LineTextInPlace<DataFlowDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.nested.announce(message),
    key: 'label',
    name: 'Text',
    shortcut: EDIT_TEXT,
    textOf: (model, id) => {
      const flow = model.flows.find((f) => f.id === id);
      return flow && (flow.text ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: setFlowText,
  });

  private readonly nextMenu = viewChild.required<NextElementMenu<FlowEndType>>('letGoMenu');
  /** A line let go on the empty canvas: the text of the flow follows the name of the element. */
  protected readonly next = new NextOnLine({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.nested.announce(message),
    rules: DFD_NEXT,
    menu: () => this.nextMenu(),
    labelOf: (type) => TYPE_TEXTS[type],
    name: (id, flowId, told) => this.nameAdded(id, flowId, told),
  });

  private readonly aheadMenu = viewChild.required<NextElementMenu<FlowEndType>>('aheadMenu');
  protected readonly followers: readonly NextElement<FlowEndType>[] = FLOW_END_TYPES.map(
    (type) => ({ type, label: TYPE_TEXTS[type] }),
  );
  /** The element the "+" adds after: nothing follows a boundary. */
  protected readonly followed = computed(() =>
    nextFrom(
      this.selection.ids(),
      this.store.model().direction,
      (id) => {
        const element = this.nested.elementOf(id);
        return element && element.type !== 'boundary' ? element.name : undefined;
      },
      'element',
    ),
  );

  private readonly insertMenu = viewChild.required<NextElementMenu<FlowEndType>>('insertMenu');
  protected readonly inserting = new LineInsert<DataFlowDiagram, FlowEndType>({
    store: this.store,
    selection: this.selection,
    renaming: this.nested.renaming,
    canvas: () => this.canvas(),
    menu: () => this.insertMenu(),
    lines: () => this.connections(),
    insert: insertElement,
  });

  protected readonly menu = {
    ...this.nested.menu,
    entries: (ids: readonly string[]) => this.inserting.entries(ids),
  };

  /** The entries of the legend of the SVG, with its samples. */
  protected readonly legendRows = computed(() => legendRowsOf(this.layout().legend));

  /** Without the place of the pointer, which would put the elements into the boundary there. */
  protected onMoved(moves: readonly CanvasMove[]): void {
    this.nested.onMoved(moves.map(({ id, position }) => ({ id, position })));
  }

  protected onKey(event: KeyboardEvent): void {
    this.nested.onKey(event);
    this.labeling.onKey(event);
  }

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    // The text that is being typed for another flow is kept first.
    this.host.querySelector<HTMLElement>('textarea.rename')?.blur();
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) {
      this.nested.announce(`No flow ${this.endsOf(link)}`);
      return;
    }
    this.selection.set([added]);
    const crossed = (this.layout().crossings.get(added) ?? []).map(elementName);
    const told = `Flow ${this.endsOf(link)}${acrossOf(crossed)} added`;
    const opens = this.labeling.typeAdded(added);
    this.nested.announce(opens ? `${told}. Type its text, then press Enter.` : told);
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveFlowEnd(model, change));
    if (this.store.model() === before) this.nested.announce(`No flow ${this.endsOf(change)}`);
  }

  protected readonly chooseShortcut = CHOOSE_NEXT;

  /** Shift+N and the "+": asks which element comes after the selected one. */
  protected chooseNext(): void {
    const from = this.followed();
    if (!from || this.viewMode.on() || this.store.locked()) return;
    const rect = this.layout().elements.get(from.id)!;
    const line = lineAhead(this.canvas(), this.host, from.id, rect, from.direction);
    this.aheadMenu().open(line, this.host.querySelector<HTMLElement>('f-flow')!);
  }

  protected addNext({ sourceId }: CanvasOpenLine, type: FlowEndType): void {
    // Also what has changed while the menu was open.
    if (this.viewMode.on() || this.store.locked()) return;
    this.addAfter(sourceId, type);
  }

  /** N: a process after the one selected element, unless nothing may follow it. */
  private addProcessAfter(): boolean {
    const from = this.followed();
    if (from) this.addAfter(from.id, 'process');
    return from !== undefined;
  }

  private addAfter(sourceId: string, type: FlowEndType): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNextElement(model, sourceId, type);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(added)!);
    const flow = this.store.model().flows.at(-1)!.id;
    this.nameAdded(added, flow, `${this.nameOf(added)} added after ${this.nameOf(sourceId)}`);
  }

  /** Asks for the name of a new element, then for the text of the flow to it. */
  private nameAdded(id: string, flowId: string, told: string): void {
    this.nested.renaming.nameAdded(id, () => {
      const named = `Named ${this.nameOf(id)}`;
      const opens = this.labeling.typeAdded(flowId);
      this.nested.announce(
        opens ? `${named}. Type the text of the flow, then press Enter.` : named,
      );
    });
    this.nested.announce(`${told}. Type its name, then press Enter.`);
  }

  private nameOf(id: string): string {
    const element = this.nested.elementOf(id);
    return element ? elementName(element) : id;
  }

  /** The names of both ends, as they are told. */
  private endsOf({ sourceId, targetId }: CanvasLink): string {
    return `from ${this.nameOf(sourceId)} to ${this.nameOf(targetId)}`;
  }

  protected addProcess(): void {
    this.nested.addFirst((diagram) => addNewElement(diagram));
    // The diagram was empty; it stays so when the document takes no change.
    const [element] = this.store.model().elements;
    if (element) this.nested.announce(`${elementName(element)} added`);
  }
}

/** What is told of the trust boundaries a flow crosses, by their names. */
function acrossOf(names: readonly string[]): string {
  if (!names.length) return '';
  return ` across the trust ${names.length === 1 ? 'boundary' : 'boundaries'} ${names.join(' and ')}`;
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
