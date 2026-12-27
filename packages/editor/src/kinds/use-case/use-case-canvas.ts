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
  ACTOR_FIGURE,
  actorTexts,
  drawUseCaseRelations,
  inSystems,
  layoutUseCaseDiagram,
  USE_CASE_CARD,
  USE_CASE_MARKERS,
  type UseCaseDiagram,
  type UseCaseElement,
  useCaseLines,
  type UseCaseRelationKind,
  useCaseSize,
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
import { droppedElements, markedTarget } from '../nested-changes';
import { RelationChoice, type RelationOption } from '../relation-choice';
import { RelationLegend } from '../relation-legend';
import { moveSelection } from '../move-selection';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addNewElement,
  addUseCaseBeside,
  drawnLine,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
  USE_CASE_NESTING,
  changeLabel,
  moveElements,
} from './use-case-changes';
import { copyText, duplicate, pasteText } from './use-case-clipboard';
import { relationMeaning, USE_CASE_LEGEND_ROWS } from './use-case-relations';
import { ADD_BESIDE, DUPLICATE, EDIT_LABEL, MOVE_SELECTION } from './use-case-shortcuts';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './use-case-texts';

/** What a node and the group of a system show. */
interface Content {
  readonly type: UseCaseElement['type'];
  readonly name: string;
  /** The name as it is drawn: that of a use case is wrapped. */
  readonly text: string;
  /** Only of an actor, with the «». */
  readonly stereotype: string;
  /** Only for an element with a color of its own. */
  readonly accent: string | undefined;
}

interface ElementNode extends CanvasNode, Content {
  readonly width: number;
  readonly height: number;
}

interface SystemGroup extends CanvasGroup, Content {
  readonly width: number;
  readonly height: number;
  /** Whether use cases lie in it. */
  readonly holds: boolean;
}

/**
 * The canvas of a use case diagram: actors and use cases as nodes, systems as groups, which lie
 * below the lines and the nodes as in the SVG, and into and out of which use cases are dragged. A
 * line drawn between two elements becomes the relation that fits them.
 */
@Component({
  selector: 'cx-use-case-canvas',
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
  templateUrl: './use-case-canvas.html',
  styleUrls: ['../nested-canvas.css', './use-case-canvas.css'],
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
export class UseCaseCanvas {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly grid = inject(GridPreference);

  protected readonly legend = viewChild(RelationLegend);
  protected readonly legendRows = USE_CASE_LEGEND_ROWS;

  /** A line that was drawn and waits for its kind. */
  protected readonly drawn = signal<
    | {
        readonly from: UseCaseElement;
        readonly to: UseCaseElement;
        readonly options: readonly RelationOption<UseCaseRelationKind>[];
      }
    | undefined
  >(undefined);
  protected readonly nameOf = elementName;

  protected readonly card = USE_CASE_CARD;
  protected readonly figure = ACTOR_FIGURE;
  protected readonly markers = USE_CASE_MARKERS;

  /** The system that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<UseCaseDiagram>({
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
        else this.renaming.addBeside(addUseCaseBeside);
      },
    );
  }

  /** Alt with an arrow. */
  private moveSelected(key: string): void {
    moveSelection(key, this.grid.gap(), {
      store: this.store,
      ids: this.selection.ids(),
      elements: USE_CASE_NESTING.elements,
      rects: USE_CASE_NESTING.rects,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: USE_CASE_NESTING.nameOf,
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

  private readonly layout = computed(() => layoutUseCaseDiagram(this.store.model()));
  /** With a `parent` only where it puts a use case into a system. */
  private readonly elements = computed(() => inSystems(this.store.model().elements));
  private readonly holders = computed(
    () => new Set(this.elements().flatMap(({ parent }) => (parent ? [parent] : []))),
  );

  private content(element: UseCaseElement): Content {
    const { type, name, color } = element;
    return {
      type,
      name,
      text: type === 'use-case' ? useCaseLines(name).join('\n') : name,
      stereotype: type === 'actor' ? actorTexts(element).stereotype.join('\n') : '',
      accent: color === undefined ? undefined : accentOf(color),
    };
  }

  protected readonly nodes = computed<readonly ElementNode[]>(() => {
    const { elements } = this.layout();
    return this.elements()
      .filter(({ type }) => type !== 'system')
      .map((element) => {
        const { x, y, width, height } = elements.get(element.id)!;
        return {
          ...this.content(element),
          id: element.id,
          position: { x, y },
          parentId: element.parent,
          label: labelOf(element),
          width,
          height,
        };
      });
  });

  /** Every system, also an empty one: a node would lie over the lines and the other nodes. */
  protected readonly groups = computed<readonly SystemGroup[]>(() => {
    const { elements } = this.layout();
    const holders = this.holders();
    return this.elements()
      .filter(({ type }) => type === 'system')
      .map((element) => {
        const { x, y, width, height } = elements.get(element.id)!;
        return {
          ...this.content(element),
          id: element.id,
          position: { x, y },
          size: { width, height },
          label: holders.has(element.id)
            ? `${labelOf(element)}, with use cases inside`
            : labelOf(element),
          holds: holders.has(element.id),
          // Lines end at a system too, so that one drawn to it is refused with the reason.
          headHeight: useCaseSize(element, true).height,
          width,
          height,
        };
      });
  });

  /** The relations as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { relations, texts } = drawUseCaseRelations(this.store.model(), this.layout());
    const names = new Map(this.elements().map((e) => [e.id, elementName(e)]));
    return relations.map(({ relation, points }) => {
      const { id, kind, from, to, label } = relation;
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        ...(kind === 'include' || kind === 'extend' ? { dashed: true, endMarker: 'arrow' } : {}),
        ...(kind === 'generalization' ? { endMarker: 'triangle' } : {}),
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
  protected readonly labeling = new LineTextInPlace<UseCaseDiagram>({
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

  private elementOf(id: string): UseCaseElement | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked()
        ? markedTarget(USE_CASE_NESTING, this.store.model(), drag)
        : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = droppedElements(USE_CASE_NESTING, model, moves);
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
    const { from, to, kinds, asks } = line;
    if (!asks) {
      this.addRelation(from, to, kinds[0]!);
      return;
    }
    const options = kinds.map((kind) => ({
      kind,
      name: RELATION_TEXTS[kind],
      meaning: relationMeaning(kind, elementName(from), elementName(to)),
    }));
    this.drawn.set({ from, to, options });
  }

  protected onKind(kind: UseCaseRelationKind): void {
    const line = this.drawn();
    this.drawn.set(undefined);
    if (line) this.addRelation(line.from, line.to, kind);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.spoken.announce('No relation added');
  }

  private addRelation(from: UseCaseElement, to: UseCaseElement, kind: UseCaseRelationKind): void {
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

  protected addUseCase(): void {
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
    this.document.querySelector<HTMLElement>('cx-use-case-canvas f-flow')?.focus();
  }
}

/** The name of an element for screen readers, an actor with its stereotype. */
function labelOf(element: UseCaseElement): string {
  const name = `${TYPE_TEXTS[element.type]} ${elementName(element)}`;
  const stereotype = element.type === 'actor' ? actorTexts(element).stereotype : [];
  return [name, ...stereotype].join(', ').replace(/\s*\n\s*/g, ' ');
}
