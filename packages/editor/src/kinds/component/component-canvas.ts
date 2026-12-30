import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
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
  tabSize,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasConnection, CanvasLink, CanvasRelink } from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasNodeTemplate,
  CanvasLineFieldTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { RelationChoice } from '../relation-choice';
import { NestedCanvas } from '../nested-canvas';
import { NextElementMenu } from '../next-element-menu';
import { RelationLegend } from '../relation-legend';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import {
  addComponentBeside,
  addNewElement,
  COMPONENT_NEXT,
  drawnLine,
  moveRelationEnd,
  relate,
  COMPONENT_NESTING,
  removeElements,
  renameElement,
  changeLabel,
} from './component-changes';
import { COMPONENT_CLIPBOARD } from './component-clipboard';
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
    NextElementMenu,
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
    '(document:copy)': 'nested.clipboard.onCopy($event)',
    '(document:cut)': 'nested.clipboard.onCut($event)',
    '(document:paste)': 'nested.clipboard.onPaste($event)',
  },
})
export class ComponentCanvas {
  private readonly store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);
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

  protected readonly nested = new NestedCanvas<ComponentDiagram, ComponentElement, Content>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    kind: COMPONENT_NESTING,
    drawing: {
      content: (element, holds) => this.content(element, holds),
      labelOf,
      headHeight: (element) => componentSize(element, true).height,
      inside: 'elements',
    },
    rects: () => this.layout().elements,
    clipboard: COMPONENT_CLIPBOARD,
    shortcuts: {
      addBeside: ADD_BESIDE,
      moveSelection: MOVE_SELECTION,
      duplicate: DUPLICATE,
    },
    rename: renameElement,
    remove: removeElements,
    addBeside: addComponentBeside,
  });

  private readonly nextMenu =
    viewChild.required<NextElementMenu<'component' | 'interface'>>(NextElementMenu);
  protected readonly next = this.nested.nextOnLine({
    rules: COMPONENT_NEXT,
    menu: () => this.nextMenu(),
    labelOf: (type) => TYPE_TEXTS[type],
    option: relationOption,
  });

  protected onKey(event: KeyboardEvent): void {
    this.nested.onKey(event);
    this.labeling.onKey(event);
  }

  protected readonly layout = computed(() => layoutComponentDiagram(this.store.model()));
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
          .map(({ text, x, y }) => ({
            key: 'label',
            text,
            position: { x, y },
          })),
      };
    });
  });

  /** The label of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<ComponentDiagram>({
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
    const { from, to, kinds } = line;
    if (kinds.length === 1) {
      this.addRelation(from, to, kinds[0]!);
      return;
    }
    const options = kinds.map(relationOption);
    this.drawn.set({ from, to, options });
  }

  protected onKind(kind: ComponentRelationKind): void {
    const line = this.drawn();
    this.drawn.set(undefined);
    if (line) this.addRelation(line.from, line.to, kind);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.nested.announce('No relation added');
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
    this.nested.announce(`${RELATION_TEXTS[kind]} ${ends} added`);
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveRelationEnd(model, change));
    if (this.store.model() !== before) return;
    const relation = before.relations.find((r) => r.id === change.id);
    const from = this.nested.elementOf(change.sourceId);
    const to = this.nested.elementOf(change.targetId);
    if (!relation || !from || !to) return;
    const ends = `from ${elementName(from)} to ${elementName(to)}`;
    this.nested.announce(`${RELATION_TEXTS[relation.kind]} cannot lead ${ends}`);
  }

  protected addComponent(): void {
    this.nested.addFirst((diagram) => addNewElement(diagram));
  }
}

/** A kind of relation as the dialog shows it. */
const relationOption = (kind: ComponentRelationKind) => ({
  kind,
  name: RELATION_TEXTS[kind],
  meaning: RELATION_MEANINGS[kind],
});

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
