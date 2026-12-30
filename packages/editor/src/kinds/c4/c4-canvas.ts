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
  mayBeRelated,
} from '@gravionlabs/cartouche-c4';
import { ancestorsOf, nestingOf, type Rect } from '@gravionlabs/cartouche-format';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasDrag,
  CanvasGroup,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasPoint,
  CanvasRelink,
} from '../../canvas/canvas-model';
import {
  CanvasGroupTemplate,
  CanvasLineFieldTemplate,
  CanvasNodeTemplate,
} from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { accentOf } from '../../canvas/accent';
import { cutFrom, DiagramClipboard } from '../diagram-clipboard';
import { announcer, onDiagramKeys } from '../diagram-keys';
import { LineTextInPlace } from '../line-text-in-place';
import { moveSelection } from '../move-selection';
import { NextElementMenu } from '../next-element-menu';
import { NextOnLine } from '../next-on-line';
import { droppedElements, markedTarget } from '../nested-changes';
import { type LegendRow, RelationLegend } from '../relation-legend';
import { RenameField } from '../rename-field';
import { RenameInPlace } from '../rename-in-place';
import {
  addElementBeside,
  addNewElement,
  C4_NESTING,
  C4_NEXT,
  moveElements,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
  setRelationText,
} from './c4-changes';
import { copyText, duplicate, pasteText } from './c4-clipboard';
import { ADD_BESIDE, DUPLICATE, EDIT_TEXT, MOVE_SELECTION } from './c4-shortcuts';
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
/** The room brought into view for the field of the text of a new relation. */
const TEXT_FIELD = { width: 200, height: 60 };
/** Room for the stroke around a sample. */
const BLEED = 1;

/**
 * The canvas of a C4 diagram: persons, systems and containers, and those with others inside as
 * frames that move what they hold, and into and out of which elements are dragged. A line drawn
 * between two of them is a relation, whose text is typed at once; its ends can be moved. A boundary is no end of a line.
 */
@Component({
  selector: 'cx-c4-canvas',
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required(Canvas);
  private readonly grid = inject(GridPreference);
  private readonly viewMode = inject(ViewMode);
  protected readonly legend = viewChild(RelationLegend);

  protected readonly card = C4_CARD;
  protected readonly legendTitle = C4_LEGEND.title;
  protected readonly legendSample = SAMPLE;

  /** The boundary that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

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
    element: this.host,
    locked: () => this.store.locked(),
    busy: () => this.canvas().connecting(),
    copy: () => copyText(this.store.model(), this.selection.ids()),
    cut: (copied) => {
      cutFrom(this.store, copied, (model) => removeElements(model, copied.ids));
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
    nameAdded: (id: string) => this.renaming.nameIfNamed(id),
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
      elements: C4_NESTING.elements,
      rects: C4_NESTING.rects,
      move: (diagram, moves) => ({ diagram: moveElements(diagram, moves) }),
      nameOf: C4_NESTING.nameOf,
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

  protected readonly layout = computed(() => layoutC4Diagram(this.store.model()));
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
          unconnectable: !mayBeRelated(element.type),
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
      .map((element) => ({
        element,
        depth: ancestorsOf(nesting, element.id).length,
      }))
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
          // Where the lines of a relation of the frame itself end, also one the reader reports.
          headHeight: c4Size(element, true).height,
          unconnectable: !mayBeRelated(element.type),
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
          endMarker: 'arrow',
          label: told.replace(/\s*\n\s*/g, ' '),
          texts: labels
            .filter(({ linkId }) => linkId === id)
            .map(({ text: rows, x, y }) => ({
              key: 'label',
              text: rows,
              position: { x, y },
            })),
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

  /** The text of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<C4Diagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    key: 'label',
    name: 'Text',
    shortcut: EDIT_TEXT,
    textOf: (model, id) => {
      const relation = model.relations.find((r) => r.id === id);
      return relation && (relation.text ?? '');
    },
    lineOf: (id) => this.connections().find((connection) => connection.id === id),
    change: setRelationText,
  });

  private readonly nextMenu =
    viewChild.required<NextElementMenu<'person' | 'system' | 'container'>>(NextElementMenu);
  /** A line let go on the empty canvas: the text of the relation follows the name of the element. */
  protected readonly next = new NextOnLine({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.spoken.announce(message),
    rules: C4_NEXT,
    menu: () => this.nextMenu(),
    labelOf: (type) => TYPE_TEXTS[type],
    name: (id, relationId, told) => {
      this.renaming.nameAdded(id, () => {
        const named = `Named ${elementName(this.elementOf(id)!)}`;
        const opens = this.labeling.typeAdded(relationId);
        this.spoken.announce(opens ? `${named}. Type its text, then press Enter.` : named);
      });
      this.spoken.announce(`${told}. Type its name, then press Enter.`);
    },
  });

  protected readonly empty = computed(() => this.store.model().elements.length === 0);

  private elementOf(id: string): C4Element | undefined {
    return this.store.model().elements.find((e) => e.id === id);
  }

  /** The names of both ends, as they are told. */
  private endsOf({ sourceId, targetId }: CanvasLink): string {
    const name = (id: string) => {
      const element = this.elementOf(id);
      return element ? elementName(element) : id;
    };
    return `from ${name(sourceId)} to ${name(targetId)}`;
  }

  /** The room of the text field of a relation, in the diagram. */
  private textAreaOf(id: string): Rect {
    const { x, y } = middleOf(this.layout().routes.get(id)!);
    const { width, height } = TEXT_FIELD;
    return { x: x - width / 2, y: y - height / 2, width, height };
  }

  protected onConnect(link: CanvasLink): void {
    if (this.store.locked()) return;
    // The text that is being typed for another relation is kept first.
    this.host.querySelector<HTMLElement>('textarea.rename')?.blur();
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) {
      this.spoken.announce(`No relation ${this.endsOf(link)}`);
      return;
    }
    this.selection.set([added]);
    const told = `Relation ${this.endsOf(link)} added`;
    this.canvas().revealWhenDrawn(this.textAreaOf(added));
    // View mode shows no field.
    if (this.viewMode.on()) {
      this.spoken.announce(told);
      return;
    }
    this.spoken.announce(`${told}. Type its text, then press Enter.`);
    this.labeling.field.nameAdded(added);
  }

  protected onRelinked(change: CanvasRelink): void {
    if (this.store.locked()) return;
    const before = this.store.model();
    this.store.apply((model) => moveRelationEnd(model, change));
    if (this.store.model() === before) {
      this.spoken.announce(`No relation ${this.endsOf(change)}`);
    }
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    this.target.set(
      drag && !this.store.locked() ? markedTarget(C4_NESTING, this.store.model(), drag) : undefined,
    );
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      const dropped = droppedElements(C4_NESTING, model, moves);
      message = dropped.message;
      return dropped.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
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

/** The point half way along a line. */
function middleOf(route: readonly CanvasPoint[]): CanvasPoint {
  const lengths = route.slice(1).map((to, i) => Math.hypot(to.x - route[i]!.x, to.y - route[i]!.y));
  let rest = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    const [from, to] = [route[i]!, route[i + 1]!];
    if (length > 0 && rest <= length) {
      const part = rest / length;
      return {
        x: from.x + (to.x - from.x) * part,
        y: from.y + (to.y - from.y) * part,
      };
    }
    rest -= length;
  }
  return route[0]!;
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
