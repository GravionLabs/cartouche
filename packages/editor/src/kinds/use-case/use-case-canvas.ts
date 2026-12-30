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
  ACTOR_FIGURE,
  actorTexts,
  drawUseCaseRelations,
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
import { RelationChoice, type RelationOption } from '../relation-choice';
import { NestedCanvas } from '../nested-canvas';
import { NextElementMenu } from '../next-element-menu';
import { RelationLegend } from '../relation-legend';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import {
  addNewElement,
  addUseCaseBeside,
  drawnLine,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
  USE_CASE_NESTING,
  USE_CASE_NEXT,
  changeLabel,
} from './use-case-changes';
import { USE_CASE_CLIPBOARD } from './use-case-clipboard';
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
    NextElementMenu,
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
    '(document:copy)': 'nested.clipboard.onCopy($event)',
    '(document:cut)': 'nested.clipboard.onCut($event)',
    '(document:paste)': 'nested.clipboard.onPaste($event)',
  },
})
export class UseCaseCanvas {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);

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

  protected readonly nested = new NestedCanvas<UseCaseDiagram, UseCaseElement, Content>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    kind: USE_CASE_NESTING,
    drawing: {
      content: contentOf,
      labelOf,
      // Lines end at a system too, so that one drawn to it is refused with the reason.
      headHeight: (element) => useCaseSize(element, true).height,
      // Every system, also an empty one: a node would lie over the lines and the other nodes.
      isGroup: ({ type }) => type === 'system',
      inside: 'use cases',
    },
    rects: () => this.layout().elements,
    clipboard: USE_CASE_CLIPBOARD,
    shortcuts: {
      addBeside: ADD_BESIDE,
      moveSelection: MOVE_SELECTION,
      duplicate: DUPLICATE,
    },
    rename: renameElement,
    remove: removeElements,
    addBeside: addUseCaseBeside,
  });

  private readonly nextMenu =
    viewChild.required<NextElementMenu<'use-case' | 'actor'>>(NextElementMenu);
  protected readonly next = this.nested.nextOnLine({
    rules: USE_CASE_NEXT,
    menu: () => this.nextMenu(),
    labelOf: (type) => TYPE_TEXTS[type],
    option: relationOption,
  });

  protected onKey(event: KeyboardEvent): void {
    this.nested.onKey(event);
    this.labeling.onKey(event);
  }

  protected readonly layout = computed(() => layoutUseCaseDiagram(this.store.model()));

  /** The relations as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { relations, texts } = drawUseCaseRelations(this.store.model(), this.layout());
    const names = new Map(this.store.model().elements.map((e) => [e.id, elementName(e)]));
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
          .map(({ text, x, y }) => ({
            key: 'label',
            text,
            position: { x, y },
          })),
      };
    });
  });

  /** The label of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<UseCaseDiagram>({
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
    const { from, to, kinds, asks } = line;
    if (!asks) {
      this.addRelation(from, to, kinds[0]!);
      return;
    }
    const options = kinds.map((kind) => relationOption(kind, elementName(from), elementName(to)));
    this.drawn.set({ from, to, options });
  }

  protected onKind(kind: UseCaseRelationKind): void {
    const line = this.drawn();
    this.drawn.set(undefined);
    if (line) this.addRelation(line.from, line.to, kind);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.nested.announce('No relation added');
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

  protected addUseCase(): void {
    this.nested.addFirst((diagram) => addNewElement(diagram));
  }
}

/** A kind of relation as the dialog shows it. */
function relationOption(
  kind: UseCaseRelationKind,
  from: string,
  to: string,
): RelationOption<UseCaseRelationKind> {
  return {
    kind,
    name: RELATION_TEXTS[kind],
    meaning: relationMeaning(kind, from, to),
  };
}

function contentOf(element: UseCaseElement): Content {
  const { type, name, color } = element;
  return {
    type,
    name,
    text: type === 'use-case' ? useCaseLines(name).join('\n') : name,
    stereotype: type === 'actor' ? actorTexts(element).stereotype.join('\n') : '',
    accent: color === undefined ? undefined : accentOf(color),
  };
}

/** The name of an element for screen readers, an actor with its stereotype. */
function labelOf(element: UseCaseElement): string {
  const name = `${TYPE_TEXTS[element.type]} ${elementName(element)}`;
  const stereotype = element.type === 'actor' ? actorTexts(element).stereotype : [];
  return [name, ...stereotype].join(', ').replace(/\s*\n\s*/g, ' ');
}
