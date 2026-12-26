import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import {
  C4_CARD,
  C4_LEGEND,
  C4_MARKERS,
  type C4Diagram,
  type C4Element,
  type C4Look,
  c4PartPath,
  c4Shape,
  c4Size,
  c4Texts,
  insetsOf,
  layoutC4Diagram,
  lookOf,
} from '@gravionlabs/cartouche-c4';
import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasGroup,
  CanvasMove,
  CanvasNode,
} from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../accent';
import { DiagramClipboard } from '../diagram-clipboard';
import { announcer } from '../diagram-keys';
import { type LegendRow, RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import { addNewElement, moveElements, removeElements, renameElement } from './c4-changes';
import { copyText, duplicate, pasteText } from './c4-clipboard';
import { DUPLICATE } from './c4-shortcuts';
import { elementName, TYPE_TEXTS } from './c4-texts';

/** A part of the outline of an element, as a path of its own. */
interface Part {
  readonly role: string;
  readonly path: string;
}

/** What a node and the group of an element with others inside show. */
interface Content {
  readonly look: C4Look;
  readonly external: boolean;
  /** Only for an element with a color of its own. */
  readonly accent: string | undefined;
  /** The rows as the SVG wraps them. */
  readonly name: string;
  readonly type: string;
  readonly description: string;
  /** As it is typed, without the wrapping. */
  readonly rawName: string;
  readonly parts: readonly Part[];
  /** The room of the texts beside the shape. */
  readonly padding: string;
}

interface ElementNode extends CanvasNode, Content {
  readonly width: number;
  readonly height: number;
}

interface ElementGroup extends CanvasGroup, Content {
  readonly width: number;
  readonly height: number;
}

/** The sample of a legend entry has the size of the one of the SVG. */
const SAMPLE = C4_LEGEND.swatch;
/** Room for the stroke around a sample. */
const BLEED = 1;

/**
 * The canvas of a C4 diagram: persons, systems and containers, and those with others inside as
 * frames that move what they hold. Relations are shown as the file has them.
 */
@Component({
  selector: 'cx-c4-canvas',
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
  templateUrl: './c4-canvas.html',
  styleUrls: ['../nested-canvas.css', './c4-canvas.css'],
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
export class C4Canvas {
  private readonly store = inject<DocumentStore<C4Diagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly legend = viewChild(RelationLegend);

  protected readonly card = C4_CARD;
  protected readonly legendTitle = C4_LEGEND.title;
  protected readonly legendSample = SAMPLE;

  /** What a screen reader is told; the canvas says itself what is selected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected readonly renaming = new RenameInPlace<C4Diagram>({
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
    busy: () => false,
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

  protected onKey(event: KeyboardEvent): void {
    this.renaming.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private readonly layout = computed(() => layoutC4Diagram(this.store.model()));
  /** As the layout and the SVG nest them. */
  private readonly nesting = computed(() => nestingOf(this.store.model().elements));

  private content(element: C4Element, holds: boolean, width: number, height: number): Content {
    const look = lookOf(element, holds);
    const texts = c4Texts(element, holds);
    const external = element.external === true;
    const { top, left, right } = insetsOf(look);
    const { paddingX, paddingY } = C4_CARD;
    return {
      look,
      external,
      accent: element.color === undefined ? undefined : accentOf(element.color),
      name: texts.name.join('\n'),
      type: texts.type.join('\n'),
      description: texts.description.join('\n'),
      rawName: element.name,
      parts: partsOf(look, { x: 0, y: 0, width, height }, external),
      padding: holds ? `${paddingY}px ${paddingX}px` : `${top + paddingY}px ${right}px 0 ${left}px`,
    };
  }

  protected readonly nodes = computed<readonly ElementNode[]>(() => {
    const { elements } = this.layout();
    const { childrenOf, parentOf } = this.nesting();
    return this.store
      .model()
      .elements.filter(({ id }) => !childrenOf.has(id))
      .map((element) => {
        const { x, y, width, height } = elements.get(element.id)!;
        return {
          ...this.content(element, false, width, height),
          id: element.id,
          position: { x, y },
          parentId: parentOf.get(element.id),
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
          ...this.content(element, true, width, height),
          id: element.id,
          position: { x, y },
          size: { width, height },
          parentId: nesting.parentOf.get(element.id),
          label: `${labelOf(element)}, with elements inside`,
          // Where the lines of a relation of the frame itself can end.
          headHeight: c4Size(element, true).height,
          width,
          height,
        };
      });
  });

  protected readonly markers = C4_MARKERS;

  /** The relations as the SVG draws them: the same lines and texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const { routes, labels } = this.layout();
    const { elements, relations } = this.store.model();
    const names = new Map(elements.map((e) => [e.id, elementName(e)]));
    return relations.flatMap(({ id, from, to, text, technology }) => {
      const path = routes.get(id);
      if (!path) return [];
      const told = [`Relation from ${names.get(from)} to ${names.get(to)}`, text, technology]
        .filter(Boolean)
        .join(', ');
      return [
        {
          id,
          sourceId: from,
          targetId: to,
          path,
          fixedEnds: true,
          endMarker: 'arrow',
          label: told.replace(/\s*\n\s*/g, ' '),
          texts: labels
            .filter(({ linkId }) => linkId === id)
            .map(({ text: rows, x, y }) => ({ key: 'label', text: rows, position: { x, y } })),
        },
      ];
    });
  });

  /** The entries of the legend of the SVG, with its samples. */
  protected readonly legendRows = computed<readonly LegendRow[]>(() =>
    (this.layout().legend?.entries ?? []).map(({ look, external, text }) => {
      const box = {
        x: BLEED,
        y: BLEED,
        width: SAMPLE.width - 2 * BLEED,
        height: SAMPLE.height - 2 * BLEED,
      };
      const [body, ...others] = partsOf(look, box, external);
      return {
        kind: external ? 'external' : look,
        name: text,
        line: body!.path,
        dashed: look === 'boundary',
        ends: others.map(({ role, path }, index) => ({
          name: `${role}-${index}`,
          path,
          fill: role === 'dot' ? 'line' : 'none',
        })),
      };
    }),
  );

  protected readonly empty = computed(() => this.store.model().elements.length === 0);

  private elementOf(id: string): C4Element | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => moveElements(model, moves));
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected addSystem(): void {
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
    this.document.querySelector<HTMLElement>('cx-c4-canvas f-flow')?.focus();
  }
}

const partsOf = (...args: Parameters<typeof c4Shape>): readonly Part[] =>
  c4Shape(...args).map((part) => ({ role: part.role, path: c4PartPath(part) }));

/** The name of an element for screen readers, with its type, technology and whether external. */
function labelOf(element: C4Element): string {
  const { type, technology, external } = element;
  return [
    `${TYPE_TEXTS[type]} ${elementName(element)}`,
    technology,
    external ? 'external' : undefined,
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/\s*\n\s*/g, ' ');
}
