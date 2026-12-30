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
  type Flowchart,
  FLOWCHART_CARD,
  FLOWCHART_MARKERS,
  FLOWCHART_SHAPES,
  type FlowchartNode,
  flowchartOutline,
  type FlowchartShape,
  flowchartSize,
  layoutFlowchart,
  shapeOf,
} from '@gravionlabs/cartouche-flowchart';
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
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { onDiagramKeys } from '../diagram-keys';
import { LineInsert } from '../line-insert';
import { LineTextInPlace } from '../line-text-in-place';
import { NestedCanvas } from '../nested-canvas';
import { lineAhead, nextFrom, toldNext } from '../next-element';
import { NextElementButton } from '../next-element-button';
import { type NextElement, NextElementMenu } from '../next-element-menu';
import { RenameField } from '../rename-field';
import {
  addNewNode,
  addNextNode,
  addNodeAfter,
  addStartNode,
  changeLineText,
  connect,
  FLOWCHART_NESTING,
  insertNode,
  isEnd,
  moveLineEnd,
  nextNodeOffer,
  removeElements,
  renameNode,
} from './flowchart-changes';
import { FLOWCHART_CLIPBOARD } from './flowchart-clipboard';
import {
  ADD_NEXT,
  CHOOSE_NEXT,
  DUPLICATE,
  EDIT_TEXT,
  GROUP,
  MOVE_SELECTION,
  UNGROUP,
} from './flowchart-shortcuts';
import { FlowchartSpeech } from './flowchart-speech';
import { nodeName, SHAPE_TEXTS } from './flowchart-texts';

/** What a node and a frame around others show. */
interface Content {
  readonly text: string;
  /** Only for one with a color of its own. */
  readonly accent: string | undefined;
  /** The outline of the shape and the lines inside it; not of a frame. */
  readonly outline: string;
  readonly detail: string | undefined;
  /** How far the shape moves the text down from the middle. */
  readonly inset: number;
}

/**
 * The canvas of a flowchart: nodes in their shapes, groups as frames, and lines that are drawn
 * from one to another.
 */
@Component({
  selector: 'cx-flowchart-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    HxButton,
    NextElementButton,
    NextElementMenu,
    NgTemplateOutlet,
    RenameField,
  ],
  templateUrl: './flowchart-canvas.html',
  styleUrls: ['../nested-canvas.css', './flowchart-canvas.css'],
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
export class FlowchartCanvas {
  private readonly store = inject<DocumentStore<Flowchart>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly chooseShortcut = CHOOSE_NEXT;
  private readonly nextMenu = viewChild.required<NextElementMenu<FlowchartShape>>(NextElementMenu);
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly speech = inject(FlowchartSpeech);

  protected readonly card = FLOWCHART_CARD;

  protected readonly layout = computed(() => layoutFlowchart(this.store.model()));

  protected readonly nested = new NestedCanvas<Flowchart, FlowchartNode, Content>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    kind: FLOWCHART_NESTING,
    drawing: {
      content: (node, _holds, rect) => content(node, rect),
      labelOf,
      headHeight: (node) => flowchartSize(node, true).height,
      isGroup: (node) => this.layout().frames.has(node.id),
      inside: 'nodes',
    },
    rects: () => this.layout().elements,
    clipboard: FLOWCHART_CLIPBOARD,
    shortcuts: { addBeside: ADD_NEXT, moveSelection: MOVE_SELECTION, duplicate: DUPLICATE },
    rename: renameNode,
    remove: removeElements,
    addBeside: addNodeAfter,
    told: (name, other, source) => toldNext(isEnd(this.store.model(), source))(name, other),
    choose: { shortcut: CHOOSE_NEXT, run: () => this.chooseNext() },
    addStart: () => this.addStart(),
  });

  protected readonly markers = FLOWCHART_MARKERS;

  /** The lines as the SVG draws them: the same ways and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { routes, labels } = this.layout();
    const { nodes, lines } = this.store.model();
    const names = new Map(nodes.map((n) => [n.id, nodeName(n)]));
    return lines.flatMap(({ id, from, to, text, style, arrow }) => {
      const path = routes.get(id);
      if (!path) return [];
      const joined = arrow === 'none' ? 'between' : arrow === 'both' ? 'both ways between' : 'from';
      const ends = `${names.get(from)} ${joined === 'from' ? 'to' : 'and'} ${names.get(to)}`;
      return {
        id,
        sourceId: from,
        targetId: to,
        path,
        ...(style ? { stroke: style } : {}),
        ...(arrow === 'both' ? { startMarker: 'arrow-start' } : {}),
        ...(arrow === 'none' ? {} : { endMarker: 'arrow' }),
        label: [`Line ${joined} ${ends}`, text?.replace(/\s*\n\s*/g, ' ')]
          .filter(Boolean)
          .join(', '),
        texts: labels
          .filter((label) => label.linkId === id)
          .map((label) => ({
            key: 'label',
            text: label.text,
            position: { x: label.x, y: label.y },
            size: label.box,
          })),
      };
    });
  });

  /** The text of a line, typed on it. */
  protected readonly labeling = new LineTextInPlace<Flowchart>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.speech.announce(message),
    key: 'label',
    name: 'Text',
    shortcut: EDIT_TEXT,
    textOf: (model, id) => {
      const line = model.lines.find((l) => l.id === id);
      return line && (line.text ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: changeLineText,
  });

  private readonly insertMenu = viewChild.required<NextElementMenu<FlowchartShape>>('insertMenu');

  protected readonly inserting = new LineInsert<Flowchart, FlowchartShape>({
    store: this.store,
    selection: this.selection,
    renaming: this.nested.renaming,
    canvas: () => this.canvas(),
    menu: () => this.insertMenu(),
    lines: () => this.connections(),
    insert: (model, id, { type, ...place }) => insertNode(model, id, { shape: type, ...place }),
  });

  protected readonly menu = { ...this.nested.menu, entries: this.inserting.entries };

  constructor() {
    onDiagramKeys(
      [GROUP, UNGROUP],
      () => this.canvas().connecting(),
      (shortcut) => {
        const ids = this.selection.ids();
        if (shortcut === GROUP) this.speech.group(ids);
        else this.speech.ungroup(ids);
      },
    );
  }

  protected onKey(event: KeyboardEvent): void {
    this.nested.onKey(event);
    this.labeling.onKey(event);
  }

  /** A move into or out of a group is told by the shared canvas, any other one here. */
  protected onMoved(moves: readonly CanvasMove[]): void {
    const before = this.store.model().nodes;
    this.nested.onMoved(moves);
    const after = this.store.model().nodes;
    if (after === before || after.some((node, i) => node.parent !== before[i]?.parent)) return;
    const [first, ...more] = moves;
    this.speech.announce(
      more.length > 0 ? `${moves.length} nodes moved` : `${this.nameOf(first!.id)} moved`,
    );
  }

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = connect(model, link);
      added = result.id;
      return result.diagram;
    });
    const ends = `from ${this.nameOf(link.sourceId)} to ${this.nameOf(link.targetId)}`;
    if (added === undefined) {
      this.speech.announce(`No line ${ends}`);
      return;
    }
    this.selection.set([added]);
    this.speech.announce(`Line ${ends} added`);
  }

  protected readonly nextNodes: readonly NextElement<FlowchartShape>[] = FLOWCHART_SHAPES.map(
    (type) => ({ type, label: SHAPE_TEXTS[type] }),
  );

  /** A line let go on the empty canvas: asks which node to add there. */
  protected onLineLetGo(line: CanvasOpenLine): void {
    if (this.unchangeable() || !nextNodeOffer(this.store.model(), line).menu) return;
    this.nextMenu().open(line, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  /** The node the "+" adds after; a flowchart has no end nothing may follow. */
  protected readonly followed = computed(() =>
    nextFrom(
      this.selection.ids(),
      this.store.model().direction,
      (id) => (this.nested.elementOf(id) ? this.nameOf(id) : undefined),
      'node',
    ),
  );

  /** The line the menu was opened for by key or with the "+". */
  private keyed: CanvasOpenLine | undefined;

  /** Shift+N and the "+": asks which node comes after the selected one. */
  protected chooseNext(): void {
    const [id, ...more] = this.selection.ids();
    if (id === undefined || more.length > 0 || !this.nested.elementOf(id)) return;
    if (this.unchangeable()) return;
    const direction = this.store.model().direction ?? 'top-bottom';
    const rect = this.layout().elements.get(id)!;
    this.keyed = lineAhead(this.canvas(), this.element, id, rect, direction);
    this.nextMenu().open(this.keyed, this.element.querySelector<HTMLElement>('f-flow')!);
  }

  protected addNext(line: CanvasOpenLine, shape: FlowchartShape): void {
    // Also what has changed while the menu was open.
    if (this.unchangeable()) return;
    const { sourceId, at } = line;
    if (line === this.keyed) {
      this.nested.renaming.addFrom(
        sourceId,
        (model) => addNodeAfter(model, sourceId, shape),
        toldNext(isEnd(this.store.model(), sourceId)),
      );
      return;
    }
    const gap = this.grid.snap() ? this.grid.gap() : undefined;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNextNode(model, { sourceId, shape, at, gap });
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(added)!);
    this.nested.renaming.nameAdded(added);
    const message = `${this.nameOf(added)} added after ${this.nameOf(sourceId)}`;
    this.nested.announce(`${message}. Type its name, then press Enter.`);
  }

  private unchangeable(): boolean {
    return this.viewMode.on() || this.store.locked();
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveLineEnd(model, change));
    const ends = `from ${this.nameOf(change.sourceId)} to ${this.nameOf(change.targetId)}`;
    this.speech.announce(
      this.store.model() === before ? `No line ${ends}` : `Line now leads ${ends}`,
    );
  }

  protected addStart(): void {
    this.addFirst(addStartNode);
  }

  protected addProcess(): void {
    this.addFirst((diagram) => addNewNode(diagram));
  }

  private addFirst(add: (diagram: Flowchart) => { diagram: Flowchart; id?: string }): void {
    this.nested.addFirst(add);
    // The diagram was empty; it stays so when the document takes no change.
    const [node] = this.store.model().nodes;
    if (node) this.speech.announce(`${nodeName(node)} added`);
  }

  private nameOf(id: string): string {
    const node = this.nested.elementOf(id);
    return node ? nodeName(node) : id;
  }
}

function content(node: FlowchartNode, { width, height }: Rect): Content {
  const shape = shapeOf(node);
  const { outline, detail } = flowchartOutline(shape, { x: 0, y: 0, width, height });
  return {
    text: node.text,
    accent: node.color === undefined ? undefined : accentOf(node.color),
    outline,
    detail,
    // The text of a database is below its upper end.
    inset: shape === 'database' ? (2 * FLOWCHART_CARD.lid - FLOWCHART_CARD.lid / 2) / 2 : 0,
  };
}

/** The name of a node for screen readers, with its shape. */
const labelOf = (node: FlowchartNode): string =>
  `${node.type === 'group' ? 'Group' : SHAPE_TEXTS[shapeOf(node)]} ${nodeName(node)}`;
