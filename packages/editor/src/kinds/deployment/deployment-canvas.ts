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
  DEPLOYMENT_CARD,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentRelationKind,
  deploymentSize,
  deploymentTexts,
  drawDeploymentRelations,
  layoutDeploymentDiagram,
  nestingOf,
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
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { LineTextInPlace } from '../line-text-in-place';
import { moveSelection } from '../move-selection';
import { droppedElements, markedTarget } from '../nested-changes';
import { RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addElementBeside,
  addNewElement,
  changeLabel,
  DEPLOYMENT_NESTING,
  moveElements,
  drawnLine,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
} from './deployment-changes';
import { copyText, duplicate, pasteText } from './deployment-clipboard';
import { DEPLOYMENT_LEGEND_ROWS } from './deployment-relations';
import { ADD_BESIDE, DUPLICATE, EDIT_LABEL, MOVE_SELECTION } from './deployment-shortcuts';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './deployment-texts';

/** What a node and the group of an element with others inside show. */
interface Content {
  /** A node is a box in three dimensions, an artifact a card with the symbol of a document. */
  readonly shape: 'node' | 'artifact';
  readonly name: string;
  readonly stereotype: string;
  /** Only for an element with a color of its own. */
  readonly accent: string | undefined;
  readonly width: number;
  readonly height: number;
  /** The top, the right side and the front of the box of a node, as paths. */
  readonly faces:
    | { readonly top: string; readonly side: string; readonly front: string }
    | undefined;
}

interface ElementNode extends CanvasNode, Content {}

interface ElementGroup extends CanvasGroup, Content {
  /** The height of the heading, above what lies inside. */
  readonly headHeight: number;
}

/**
 * The canvas of a deployment diagram: nodes and artifacts, those with others inside as groups, into
 * and out of which elements are dragged, and the relations between them. Elements are added, moved,
 * renamed, copied and deleted. A line drawn between two elements becomes the relation that fits them;
 * relations are labeled and deleted and their ends moved.
 */
@Component({
  selector: 'cx-deployment-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    NgTemplateOutlet,
    RelationLegend,
    RenameField,
  ],
  templateUrl: './deployment-canvas.html',
  styleUrls: ['../nested-canvas.css', './deployment-canvas.css'],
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
export class DeploymentCanvas {
  private readonly store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly grid = inject(GridPreference);
  protected readonly legend = viewChild(RelationLegend);
  protected readonly legendRows = DEPLOYMENT_LEGEND_ROWS;

  protected readonly card = DEPLOYMENT_CARD;

  /** The element that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<DeploymentDiagram>({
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
        else this.renaming.addBeside(addElementBeside);
      },
    );
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: DEPLOYMENT_NESTING.elements,
      rects: DEPLOYMENT_NESTING.rects,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: DEPLOYMENT_NESTING.nameOf,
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

  private readonly layout = computed(() => layoutDeploymentDiagram(this.store.model()));
  private readonly nesting = computed(() => nestingOf(this.store.model().elements));

  private content(element: DeploymentElement): Content {
    const { width, height } = this.layout().elements.get(element.id)!;
    return {
      shape: element.type,
      name: element.name,
      stereotype: deploymentTexts(element).stereotype.join('\n'),
      accent: element.color === undefined ? undefined : accentOf(element.color),
      width,
      height,
      faces: element.type === 'node' ? facesOf(width, height) : undefined,
    };
  }

  private positionOf({ id }: DeploymentElement): { x: number; y: number } {
    const { x, y } = this.layout().elements.get(id)!;
    return { x, y };
  }

  protected readonly nodes = computed<readonly ElementNode[]>(() => {
    const { childrenOf, parentOf } = this.nesting();
    return this.store
      .model()
      .elements.filter(({ id }) => !childrenOf.has(id))
      .map((element) => ({
        ...this.content(element),
        id: element.id,
        position: this.positionOf(element),
        parentId: parentOf.get(element.id),
        label: labelOf(element),
      }));
  });

  /** The outer ones first, so that what lies in them is on top. */
  protected readonly groups = computed<readonly ElementGroup[]>(() => {
    const nesting = this.nesting();
    return this.store
      .model()
      .elements.filter(({ id }) => nesting.childrenOf.has(id))
      .map((element) => ({ element, depth: ancestorsOf(nesting, element.id).length }))
      .sort((a, b) => a.depth - b.depth)
      .map(({ element }) => {
        const content = this.content(element);
        return {
          ...content,
          id: element.id,
          position: this.positionOf(element),
          size: { width: content.width, height: content.height },
          parentId: nesting.parentOf.get(element.id),
          label: `${labelOf(element)}, with elements inside`,
          headHeight: deploymentSize(element, true).height,
        };
      });
  });

  protected readonly markers = { arrow: CLASS_MARKERS.arrow };

  /** The relations as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { relations, texts } = drawDeploymentRelations(this.store.model(), this.layout());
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
  protected readonly labeling = new LineTextInPlace<DeploymentDiagram>({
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

  private elementOf(id: string): DeploymentElement | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked()
        ? markedTarget(DEPLOYMENT_NESTING, this.store.model(), drag)
        : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = droppedElements(DEPLOYMENT_NESTING, model, moves);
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
    const { from, to, kind } = line;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, { from: from.id, to: to.id, kind });
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.announceRelation(kind, from, to, 'added');
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveRelationEnd(model, change));
    if (this.store.model() !== before) return;
    const relation = before.relations.find((r) => r.id === change.id);
    const from = this.elementOf(change.sourceId);
    const to = this.elementOf(change.targetId);
    if (relation && from && to) this.announceRelation(relation.kind, from, to, 'refused');
  }

  private announceRelation(
    kind: DeploymentRelationKind,
    from: DeploymentElement,
    to: DeploymentElement,
    outcome: 'added' | 'refused',
  ): void {
    const ends = `from ${elementName(from)} to ${elementName(to)}`;
    this.spoken.announce(
      outcome === 'added'
        ? `${RELATION_TEXTS[kind]} ${ends} added`
        : `${RELATION_TEXTS[kind]} cannot lead ${ends}`,
    );
  }

  protected addNode(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewElement(model, 'node');
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
    // The button that had the focus is gone.
    this.document.querySelector<HTMLElement>('cx-deployment-canvas f-flow')?.focus();
  }
}

/** The faces of the box of a node within its rectangle, as the SVG draws them. */
function facesOf(width: number, height: number): NonNullable<Content['faces']> {
  const { depth } = DEPLOYMENT_CARD;
  const edge = width - depth;
  return {
    top: `M0 ${depth}L${depth} 0H${width}L${edge} ${depth}Z`,
    side: `M${edge} ${depth}L${width} 0V${height - depth}L${edge} ${height}Z`,
    front: `M0 ${depth}H${edge}V${height}H0Z`,
  };
}

/** The name of an element for screen readers, with the stereotype of a node. */
function labelOf(element: DeploymentElement): string {
  const name = `${TYPE_TEXTS[element.type]} ${elementName(element)}`;
  const stereotype = element.type === 'node' ? deploymentTexts(element).stereotype : [];
  return [name, ...stereotype].join(', ').replace(/\s*\n\s*/g, ' ');
}
