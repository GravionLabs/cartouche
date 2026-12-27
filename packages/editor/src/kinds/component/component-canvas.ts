import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  ancestorsOf,
  CLASS_MARKERS,
  COMPONENT_CARD,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentRelationKind,
  componentSize,
  componentTexts,
  drawComponentRelations,
  interfaceCircle,
  layoutComponentDiagram,
  nestingOf,
  tabSize,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import { GridPreference } from '../../canvas/grid-preference';
import type {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasRelink,
} from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasNodeTemplate,
  CanvasLineFieldTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { RelationChoice } from '../relation-choice';
import { RelationLegend } from '../relation-legend';
import { droppedElements, markedTarget } from '../nested-changes';
import { moveSelection } from '../move-selection';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addComponentBeside,
  addNewElement,
  drawnLine,
  moveRelationEnd,
  relate,
  COMPONENT_NESTING,
  removeElements,
  renameElement,
  changeLabel,
  moveElements,
} from './component-changes';
import { copyText, duplicate, pasteText } from './component-clipboard';
import { COMPONENT_LEGEND_ROWS } from './component-relations';
import { ADD_BESIDE, DUPLICATE, EDIT_LABEL, MOVE_SELECTION } from './component-shortcuts';
import { elementName, RELATION_MEANINGS, RELATION_TEXTS, TYPE_TEXTS } from './component-texts';

type Side = 'top' | 'right' | 'bottom' | 'left';

/** How an element is drawn: as the SVG draws it. */
type Shape = 'card' | 'frame' | 'folder' | 'circle';

/** What a node and the group of an element with others inside show. */
interface Content {
  readonly shape: Shape;
  /** Whether it has the symbol of a component. */
  readonly symbol: boolean;
  readonly name: string;
  readonly stereotype: string;
  /** Only for an element with a color of its own. */
  readonly accent: string | undefined;
  /** The tab of a folder. */
  readonly tab: { readonly width: number; readonly height: number } | undefined;
  /** The half circles around the circle of an interface, as paths. */
  readonly sockets: readonly string[];
}

interface ElementNode extends CanvasNode, Content {
  readonly width: number;
  readonly height: number;
}

interface ElementGroup extends CanvasGroup, Content {
  readonly width: number;
  readonly height: number;
  /** The height of the heading, above what lies inside. */
  readonly headHeight: number;
}

/**
 * The canvas of a component diagram: components, packages and interfaces, those with others inside
 * as groups, into and out of which elements are dragged. A line drawn between two elements becomes
 * the relation that fits them.
 */
@Component({
  selector: 'cx-component-canvas',
  imports: [
    Canvas,
    CanvasLineFieldTemplate,
    CanvasGroupTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    NgTemplateOutlet,
    RelationChoice,
    RelationLegend,
    RenameField,
  ],
  templateUrl: './component-canvas.html',
  styleUrls: ['../nested-canvas.css', './component-canvas.css'],
  // The styles reach the elements f-flow draws.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class ComponentCanvas {
  private readonly store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly grid = inject(GridPreference);
  protected readonly legend = viewChild(RelationLegend);
  protected readonly legendRows = COMPONENT_LEGEND_ROWS;

  /** A line that was drawn and waits for its kind, its ends in the direction of the file. */
  protected readonly drawn = signal<
    | {
        readonly from: ComponentElement;
        readonly to: ComponentElement;
        readonly options: readonly {
          readonly kind: ComponentRelationKind;
          readonly name: string;
          readonly meaning: string;
        }[];
      }
    | undefined
  >(undefined);
  protected readonly nameOf = elementName;

  protected readonly card = COMPONENT_CARD;

  /** The element that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<ComponentDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    has: (id) => this.elementOf(id) !== undefined,
    nameOf: (id) => {
      const element = this.elementOf(id);
      return element ? elementName(element) : '';
    },
    areaOf: (id) => this.layout().elements.get(id)!,
    rename: renameElement,
  });

  protected readonly clipboard = new DiagramClipboard({
    document: inject(DOCUMENT),
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: ({ ids }) => {
      this.store.apply((model) => removeElements(model, ids));
      this.selection.clear();
    },
    paste: (text) => pasteText(this.store, text, this.canvas().viewMiddle()),
    duplicate: () => {
      this.renaming.forgetAdded();
      return duplicate(this.store, this.selection.ids());
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.spoken.announce(message),
  });

  protected readonly menu = {
    clipboard: this.clipboard,
    canRename: (id: string) => this.renaming.can(id),
    rename: (id: string) => this.renaming.start(id),
  };

  constructor() {
    onDiagramKeys(
      [ADD_BESIDE, MOVE_SELECTION],
      () => this.canvas().connecting(),
      (shortcut, event) => {
        if (shortcut === MOVE_SELECTION) this.moveSelected(event.key);
        else this.renaming.addBeside(addComponentBeside);
      },
    );
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: COMPONENT_NESTING.elements,
      rects: COMPONENT_NESTING.rects,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: COMPONENT_NESTING.nameOf,
      things: 'elements',
      reveal: (rect) => this.canvas().reveal(rect, false),
      announce: (message) => this.spoken.announce(message),
    });
  }

  protected onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.labeling.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private readonly layout = computed(() => layoutComponentDiagram(this.store.model()));
  private readonly nesting = computed(() => nestingOf(this.store.model().elements));
  private readonly drawing = computed(() =>
    drawComponentRelations(this.store.model(), this.layout()),
  );

  private content(element: ComponentElement, holds: boolean): Content {
    const shape: Shape =
      element.type === 'package'
        ? 'folder'
        : holds
          ? 'frame'
          : element.type === 'interface'
            ? 'circle'
            : 'card';
    return {
      shape,
      symbol: element.type === 'component',
      name: element.name,
      stereotype: componentTexts(element).stereotype.join('\n'),
      accent: element.color === undefined ? undefined : accentOf(element.color),
      tab: shape === 'folder' ? tabSize(element) : undefined,
      sockets: shape === 'circle' ? this.socketsOf(element.id) : [],
    };
  }

  /** The half circles of an interface, within its rectangle. */
  private socketsOf(id: string): readonly string[] {
    const sockets = this.drawing().sockets.filter((s) => s.interfaceId === id);
    if (sockets.length === 0) return [];
    const rect = this.layout().elements.get(id)!;
    const { x, y } = interfaceCircle(rect);
    return sockets.map(({ side }) =>
      halfCircle(x - rect.x, y - rect.y, COMPONENT_CARD.socket, side),
    );
  }

  /** The id of the group an element lies in. */
  private parentOf({ id }: ComponentElement): string | undefined {
    return this.nesting().parentOf.get(id);
  }

  protected readonly nodes = computed<readonly ElementNode[]>(() => {
    const { elements } = this.layout();
    const { childrenOf } = this.nesting();
    return this.store
      .model()
      .elements.filter(({ id }) => !childrenOf.has(id))
      .map((element) => {
        const { x, y, width, height } = elements.get(element.id)!;
        return {
          ...this.content(element, false),
          id: element.id,
          position: { x, y },
          parentId: this.parentOf(element),
          label: labelOf(element),
          width,
          height,
        };
      });
  });

  /** The outer ones first, so that what lies in them is on top. */
  protected readonly groups = computed<readonly ElementGroup[]>(() => {
    const { elements } = this.layout();
    const nesting = this.nesting();
    return this.store
      .model()
      .elements.filter(({ id }) => nesting.childrenOf.has(id))
      .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
      .sort((a, b) => a.depth - b.depth)
      .map(({ element }) => {
        const { x, y, width, height } = elements.get(element.id)!;
        return {
          ...this.content(element, true),
          id: element.id,
          position: { x, y },
          size: { width, height },
          parentId: this.parentOf(element),
          label: `${labelOf(element)}, with elements inside`,
          headHeight: componentSize(element, true).height,
          width,
          height,
        };
      });
  });

  protected readonly markers = { arrow: CLASS_MARKERS.arrow };

  /** The relations as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { relations, texts } = this.drawing();
    const names = new Map(this.store.model().elements.map((e) => [e.id, elementName(e)]));
    return relations.map(({ relation, points }) => {
      const { id, kind, from, to, label } = relation;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        ...(kind === 'depends-on' ? { dashed: true, endMarker: 'arrow' } : {}),
        label: [
          `${RELATION_TEXTS[kind]} from ${names.get(from)} to ${names.get(to)}`,
          label?.replace(/\s*\n\s*/g, ' '),
        ]
          .filter(Boolean)
          .join(', '),
        texts: texts
          .filter((text) => text.relationId === id)
          .map(({ text, x, y }) => ({ key: 'label', text, position: { x, y } })),
      };
    });
  });

  /** The label of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<ComponentDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    key: 'label',
    name: 'Label',
    shortcut: EDIT_LABEL,
    textOf: (model, id) => {
      const relation = model.relations.find((r) => r.id === id);
      return relation && (relation.label ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: changeLabel,
  });

  protected readonly empty = computed(() => this.store.model().elements.length === 0);

  private elementOf(id: string): ComponentElement | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked()
        ? markedTarget(COMPONENT_NESTING, this.store.model(), drag)
        : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = droppedElements(COMPONENT_NESTING, model, moves);
      message = dropped.message;
      return dropped.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    const line = drawnLine(this.store.model(), link);
    if (!line) return;
    if ('refused' in line) {
      this.spoken.announce(line.refused);
      return;
    }
    const { from, to, kinds } = line;
    if (kinds.length === 1) {
      this.addRelation(from, to, kinds[0]!);
      return;
    }
    const options = kinds.map((kind) => ({
      kind,
      name: RELATION_TEXTS[kind],
      meaning: RELATION_MEANINGS[kind],
    }));
    this.drawn.set({ from, to, options });
  }

  protected onKind(kind: ComponentRelationKind): void {
    const line = this.drawn();
    this.drawn.set(undefined);
    if (line) this.addRelation(line.from, line.to, kind);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.spoken.announce('No relation added');
  }

  private addRelation(
    from: ComponentElement,
    to: ComponentElement,
    kind: ComponentRelationKind,
  ): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, { from: from.id, to: to.id, kind });
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    const ends = `from ${elementName(from)} to ${elementName(to)}`;
    this.spoken.announce(`${RELATION_TEXTS[kind]} ${ends} added`);
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveRelationEnd(model, change));
    if (this.store.model() !== before) return;
    const relation = before.relations.find((r) => r.id === change.id);
    const from = this.elementOf(change.sourceId);
    const to = this.elementOf(change.targetId);
    if (!relation || !from || !to) return;
    const ends = `from ${elementName(from)} to ${elementName(to)}`;
    this.spoken.announce(`${RELATION_TEXTS[relation.kind]} cannot lead ${ends}`);
  }

  protected addComponent(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewElement(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
    // The button that had the focus is gone.
    this.document.querySelector<HTMLElement>('cx-component-canvas f-flow')?.focus();
  }
}

/** The half of a circle that is open towards `side`, as `socket` of the SVG draws it. */
function halfCircle(x: number, y: number, radius: number, side: Side): string {
  const [fromX, fromY, toX, toY] = {
    top: [x - radius, y, x + radius, y],
    right: [x, y - radius, x, y + radius],
    bottom: [x + radius, y, x - radius, y],
    left: [x, y + radius, x, y - radius],
  }[side] as [number, number, number, number];
  return `M${fromX} ${fromY}A${radius} ${radius} 0 0 1 ${toX} ${toY}`;
}

/** The name of an element for screen readers, with its stereotype. */
function labelOf(element: ComponentElement): string {
  const name = `${TYPE_TEXTS[element.type]} ${elementName(element)}`;
  return [name, ...componentTexts(element).stereotype].join(', ').replace(/\s*\n\s*/g, ' ');
}
