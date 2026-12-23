import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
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
  useCaseSize,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasGroup,
  CanvasMove,
  CanvasNode,
} from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { announcer } from '../diagram-keys';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import { addNewElement, moveElements, removeElements, renameElement } from './use-case-changes';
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
 * below the lines and the nodes as in the SVG. Its relations can be selected and deleted.
 */
@Component({
  selector: 'cx-use-case-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasNodeTemplate,
    HxButton,
    NgTemplateOutlet,
    RenameField,
  ],
  templateUrl: './use-case-canvas.html',
  styleUrls: ['../nested-canvas.css', './use-case-canvas.css'],
  // The styles reach the elements f-flow draws.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'renaming.onKey($event)' },
})
export class UseCaseCanvas {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);

  protected readonly card = USE_CASE_CARD;
  protected readonly figure = ACTOR_FIGURE;
  protected readonly markers = USE_CASE_MARKERS;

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
          // Lines end at a system too.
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
        fixedEnds: true,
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

  protected readonly empty = computed(() => this.store.model().elements.length === 0);

  private elementOf(id: string): UseCaseElement | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => moveElements(model, moves));
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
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
