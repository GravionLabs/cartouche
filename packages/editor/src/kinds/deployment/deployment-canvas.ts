import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Rect } from '@gravionlabs/cartouche-format';
import {
  CLASS_MARKERS,
  DEPLOYMENT_CARD,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentRelationKind,
  deploymentSize,
  deploymentTexts,
  drawDeploymentRelations,
  layoutDeploymentDiagram,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasConnection, CanvasLink, CanvasRelink } from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { LineTextInPlace } from '../line-text-in-place';
import { NestedCanvas } from '../nested-canvas';
import { NextElementMenu } from '../next-element-menu';
import { RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import {
  addElementBeside,
  addNewElement,
  changeLabel,
  DEPLOYMENT_NESTING,
  DEPLOYMENT_NEXT,
  drawnLine,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
} from './deployment-changes';
import { DEPLOYMENT_CLIPBOARD } from './deployment-clipboard';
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
  /** The top, the right side and the front of the box of a node, as paths. */
  readonly faces:
    | { readonly top: string; readonly side: string; readonly front: string }
    | undefined;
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
    NextElementMenu,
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
    '(document:copy)': 'nested.clipboard.onCopy($event)',
    '(document:cut)': 'nested.clipboard.onCut($event)',
    '(document:paste)': 'nested.clipboard.onPaste($event)',
  },
})
export class DeploymentCanvas {
  private readonly store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly legend = viewChild(RelationLegend);
  protected readonly legendRows = DEPLOYMENT_LEGEND_ROWS;

  protected readonly card = DEPLOYMENT_CARD;

  protected readonly nested = new NestedCanvas<DeploymentDiagram, DeploymentElement, Content>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    kind: DEPLOYMENT_NESTING,
    drawing: {
      content: (element, _holds, rect) => contentOf(element, rect),
      labelOf,
      headHeight: (element) => deploymentSize(element, true).height,
      inside: 'elements',
    },
    rects: () => this.layout().elements,
    clipboard: DEPLOYMENT_CLIPBOARD,
    shortcuts: {
      addBeside: ADD_BESIDE,
      moveSelection: MOVE_SELECTION,
      duplicate: DUPLICATE,
    },
    rename: renameElement,
    remove: removeElements,
    addBeside: addElementBeside,
  });

  private readonly nextMenu =
    viewChild.required<NextElementMenu<'node' | 'artifact'>>(NextElementMenu);
  protected readonly next = this.nested.nextOnLine({
    rules: DEPLOYMENT_NEXT,
    menu: () => this.nextMenu(),
    labelOf: (type) => TYPE_TEXTS[type],
  });

  protected onKey(event: KeyboardEvent): void {
    this.nested.onKey(event);
    this.labeling.onKey(event);
  }

  protected readonly layout = computed(() => layoutDeploymentDiagram(this.store.model()));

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
          .map(({ text, x, y }) => ({
            key: 'label',
            text,
            position: { x, y },
          })),
      };
    });
  });

  /** The label of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<DeploymentDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.nested.announce(message),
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

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    const line = drawnLine(this.store.model(), link);
    if (!line) return;
    if ('refused' in line) {
      this.nested.announce(line.refused);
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
    const from = this.nested.elementOf(change.sourceId);
    const to = this.nested.elementOf(change.targetId);
    if (relation && from && to) this.announceRelation(relation.kind, from, to, 'refused');
  }

  private announceRelation(
    kind: DeploymentRelationKind,
    from: DeploymentElement,
    to: DeploymentElement,
    outcome: 'added' | 'refused',
  ): void {
    const ends = `from ${elementName(from)} to ${elementName(to)}`;
    this.nested.announce(
      outcome === 'added'
        ? `${RELATION_TEXTS[kind]} ${ends} added`
        : `${RELATION_TEXTS[kind]} cannot lead ${ends}`,
    );
  }

  protected addNode(): void {
    this.nested.addFirst((diagram) => addNewElement(diagram, 'node'));
  }
}

function contentOf(element: DeploymentElement, { width, height }: Rect): Content {
  return {
    shape: element.type,
    name: element.name,
    stereotype: deploymentTexts(element).stereotype.join('\n'),
    accent: element.color === undefined ? undefined : accentOf(element.color),
    faces: element.type === 'node' ? facesOf(width, height) : undefined,
  };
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
