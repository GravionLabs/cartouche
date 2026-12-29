import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import {
  CLASS_MARKERS,
  classRelationStyle,
  ENUMERATION_STEREOTYPES,
  type Class,
  type Relation,
  type ClassDiagram,
  drawClassRelations,
  layoutClassDiagram,
  nestingOf,
  outerPackagesFirst,
  type RelationKind,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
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
import { accentOf } from '../accent';
import { Selection } from '../../documents/view-state';
import { GridPreference } from '../../canvas/grid-preference';
import { ViewMode } from '../../canvas/view-mode';
import { mayRun, type Shortcut, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import { announcer, onDiagramKeys } from '../diagram-keys';
import {
  addClassBeside,
  addLine,
  addNewClass,
  type CardLine,
  changeLine,
  changeLabel,
  lineText,
  markedPackage,
  moveElements,
  moveRelation,
  nudgeClass,
  packageDropText,
  relate,
  removeElements,
  renameElement,
} from './class-changes';
import { DiagramClipboard } from '../diagram-clipboard';
import { copyText, duplicate, pasteText } from './class-clipboard';
import {
  ADD_ATTRIBUTE,
  ADD_BESIDE,
  ADD_METHOD,
  DUPLICATE,
  EDIT_LABEL,
  MOVE_CLASS,
} from './class-shortcuts';
import { LineTextInPlace } from '../line-text-in-place';
import { RenameField } from '../rename-field';
import { MemberBar } from './member-bar';
import { RelationChoice } from '../relation-choice';
import { RelationLegend } from '../relation-legend';
import { RELATION_KIND_TEXTS, RELATION_LEGEND_ROWS, RELATION_OPTIONS } from './relation-kinds';

interface ClassNode extends CanvasNode {
  readonly source: Class;
  readonly width: number;
  readonly accent: string;
}

interface PackageGroup extends CanvasGroup {
  readonly name: string;
  /** Empty when it says nothing the name does not. */
  readonly layer: string;
}

const RENAME = shortcutById('rename')!;

/** What the field of a line is called. */
const LINE_NAMES = {
  stereotype: 'Stereotype',
  values: 'Value',
  attributes: 'Attribute',
  methods: 'Method',
  notes: 'Note',
} as const;

/** What an empty field for a new line shows: the form of the line. */
const PLACEHOLDERS = {
  stereotype: 'stereotype',
  values: 'VALUE',
  attributes: '+name: Type',
  methods: '+name(param: Type): Type',
  notes: 'Note',
} as const;

/** The part of a class a new line is being typed in. */
interface Adding {
  readonly classId: string;
  readonly part: CardLine['part'];
}

let canvases = 0;

/** What the label of a relation says about its direction; nothing without an arrowhead. */
function navigationText(
  { kind, from, to, navigable }: Relation,
  names: ReadonlyMap<string, string>,
): string | undefined {
  if (kind !== 'association' || !navigable) return undefined;
  if (navigable === 'both') return 'navigable both ways';
  return `navigable to ${names.get(navigable === 'to' ? to : from)}`;
}

/** The canvas of a class diagram: packages with their classes as cards, and their relations. */
@Component({
  selector: 'cx-class-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasLineFieldTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    MemberBar,
    NgTemplateOutlet,
    RelationChoice,
    RelationLegend,
    RenameField,
  ],
  templateUrl: './class-canvas.html',
  styleUrl: './class-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-class-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:copy)': 'clipboard.onCopy($event)',
    '(document:cut)': 'clipboard.onCut($event)',
    '(document:paste)': 'clipboard.onPaste($event)',
  },
})
export class ClassCanvas {
  private readonly store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  protected readonly viewMode = inject(ViewMode);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  protected readonly legend = viewChild(RelationLegend);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly grid = inject(GridPreference);
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');

  /** The class or package whose name is being typed on the canvas. */
  protected readonly renaming = signal<string | undefined>(undefined);

  private readonly lineField = viewChild<ElementRef<HTMLTextAreaElement>>('lineField');

  /** The other line of a card that is being typed. */
  protected readonly editing = signal<CardLine | undefined>(undefined);
  /** Why the typed line cannot be read. */
  protected readonly lineError = signal<string | undefined>(undefined);
  protected readonly errorId = `cx-class-line-error-${++canvases}`;
  protected readonly lineNames = LINE_NAMES;
  protected readonly lineText = lineText;
  /** The context of a template has no type. */
  protected readonly asPart = (part: unknown) => part as CardLine['part'];

  private readonly addField = viewChild<ElementRef<HTMLTextAreaElement>>('addField');

  /** Where a new line is being typed; the empty field is no part of the document. */
  protected readonly adding = signal<Adding | undefined>(undefined);
  protected readonly placeholders = PLACEHOLDERS;

  /** The class that has the bar to add to it. */
  protected readonly barClass = computed(() => {
    const [id, ...more] = this.selection.ids();
    return more.length > 0 || this.store.locked() || this.viewMode.on() ? undefined : id;
  });

  /** The package that would take what is being dragged, which is marked. */
  protected readonly target = signal<string | undefined>(undefined);

  /** What a screen reader is told; the canvas says itself what is selected and connected. */
  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  /** The model right after a class was added by key: its name then belongs to the same step. */
  private added: ClassDiagram | undefined;

  constructor() {
    onDiagramKeys(
      [ADD_BESIDE, ADD_ATTRIBUTE, ADD_METHOD, MOVE_CLASS],
      () => this.canvas().connecting(),
      (shortcut, event) => this.onDiagramKey(shortcut, event),
    );
    const onTab = (event: KeyboardEvent) => {
      if (event.key === 'Tab') this.tabToBar(event);
    };
    this.document.addEventListener('keydown', onTab, true);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', onTab, true));
    effect(() => {
      const field = this.nameField()?.nativeElement ?? this.lineField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
    effect(() => this.addField()?.nativeElement.focus({ preventScroll: true }));
  }

  private readonly layout = computed(() => layoutClassDiagram(this.store.model()));

  protected readonly groups = computed<readonly PackageGroup[]>(() => {
    const { elements } = this.layout();
    const diagram = this.store.model();
    const { parentOf } = nestingOf(diagram.packages);
    const names = new Map(diagram.packages.map((p) => [p.id, p.name]));
    return outerPackagesFirst(diagram).map((p) => {
      const { x, y, width, height } = elements.get(p.id)!;
      const parentId = parentOf.get(p.id);
      return {
        id: p.id,
        position: { x, y },
        size: { width, height },
        parentId,
        label: `Package ${p.name}${parentId === undefined ? '' : `, in package ${names.get(parentId)}`}`,
        name: p.name,
        layer: p.layer && p.layer.toLowerCase() !== p.name.toLowerCase() ? p.layer : '',
      };
    });
  });

  protected readonly nodes = computed<readonly ClassNode[]>(() => {
    const { elements } = this.layout();
    const { classes, packages } = this.store.model();
    const names = new Map(packages.map((p) => [p.id, p.name]));
    return classes.map((c) => {
      const { x, y, width } = elements.get(c.id)!;
      const within = c.package === undefined ? undefined : names.get(c.package);
      return {
        id: c.id,
        position: { x, y },
        parentId: within === undefined ? undefined : c.package,
        label: [
          `${c.abstract ? 'Abstract class' : 'Class'} ${c.name}`,
          c.stereotype,
          within === undefined ? undefined : `in package ${within}`,
        ]
          .filter(Boolean)
          .join(', '),
        source: c,
        width,
        accent: accentOf(c.color),
      };
    });
  });

  protected readonly markers = CLASS_MARKERS;
  protected readonly relationOptions = RELATION_OPTIONS;
  protected readonly legendRows = RELATION_LEGEND_ROWS;

  /** The relations as the SVG draws them: the same lines, texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const diagram = this.store.model();
    const { relations, texts } = drawClassRelations(diagram, this.layout());
    const names = new Map(diagram.classes.map((c) => [c.id, c.name]));
    return relations.map(({ relation, points }) => {
      const { id, kind, from, to } = relation;
      const own = texts.filter((text) => text.relationId === id);
      const { start, end, dashed } = classRelationStyle(relation);
      const direction = navigationText(relation, names);
      return {
        id,
        sourceId: from,
        targetId: to,
        path: points,
        dashed,
        startMarker: start,
        endMarker: end,
        label: [
          `${RELATION_KIND_TEXTS[kind].name} from ${names.get(from)} to ${names.get(to)}`,
          ...(direction ? [direction] : []),
          ...own.map((t) => (t.role === 'label' ? t.text : `${t.role} ${t.text}`)),
        ].join(', '),
        texts: own.map(({ role, text, box }) => ({
          key: role,
          text,
          position: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        })),
      };
    });
  });

  /** The label of a relation, edited on its line. */
  protected readonly labeling = new LineTextInPlace<ClassDiagram>({
    store: this.store,
    selection: this.selection,
    canvas: () => this.canvas(),
    announce: (message) => this.announce(message),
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

  /** A line that was drawn and waits for its kind. */
  protected readonly drawn = signal<(CanvasLink & { from: string; to: string }) | undefined>(
    undefined,
  );

  protected readonly empty = computed(() => {
    const { classes, packages } = this.store.model();
    return classes.length === 0 && packages.length === 0;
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
      this.added = undefined;
      return duplicate(this.store, this.selection.ids());
    },
    show: ({ ids, area }) => {
      this.selection.set(ids);
      this.canvas().revealWhenDrawn(area, true);
    },
    announce: (message) => this.announce(message),
  });

  protected readonly menu = {
    clipboard: this.clipboard,
    canRename: (id: string) => {
      const { classes, packages } = this.store.model();
      return [...classes, ...packages].some((e) => e.id === id);
    },
    rename: (id: string) => {
      if (!this.store.locked()) this.editName(id);
    },
  };

  protected onKey(event: KeyboardEvent): void {
    this.startRename(event);
    this.labeling.onKey(event);
    this.clipboard.onDuplicate(event, DUPLICATE);
  }

  private startRename(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.selection.ids();
    const { classes, packages } = this.store.model();
    if (id === undefined || more.length > 0) return;
    if (![...classes, ...packages].some((e) => e.id === id)) return;
    event.preventDefault();
    this.editName(id);
  }

  /** A double click on a name does what F2 does to the selection. */
  protected renameAt(event: MouseEvent, id: string): void {
    // f-flow zooms in on a double click outside a node, as on the name of a package.
    event.stopPropagation();
    // With a modifier the clicks change the selection.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.store.locked() || !this.canvas().doubleClicked()) return;
    this.selection.set([id]);
    this.editName(id);
  }

  /** Whether the field stands for this line; not once the model says something else there. */
  protected isEditing(
    classId: string,
    part: CardLine['part'],
    index: number,
    original: CardLine['original'],
  ): boolean {
    const line = this.editing();
    return (
      line?.classId === classId &&
      line.part === part &&
      line.index === index &&
      line.original === original
    );
  }

  /** A double click on another line of a card opens a field for it. */
  protected editAt(event: MouseEvent, line: CardLine): void {
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.store.locked() || !this.canvas().doubleClicked()) return;
    this.selection.set([line.classId]);
    this.canvas().reveal(this.layout().elements.get(line.classId)!, false);
    this.lineError.set(undefined);
    this.editing.set(line);
  }

  private editName(id: string): void {
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
  }

  /** The part of this class a new line is typed in, if any. */
  protected addingTo(classId: string): CardLine['part'] | undefined {
    const adding = this.adding();
    return adding?.classId === classId && !this.store.locked() ? adding.part : undefined;
  }

  protected hasValues({ stereotype, values }: Class): boolean {
    return values !== undefined || ENUMERATION_STEREOTYPES.includes(stereotype ?? '');
  }

  /** Opens an empty field at the end of a part; what is typed in another one is taken first. */
  protected startAdd(classId: string, part: CardLine['part']): void {
    if (this.store.locked()) return;
    const open = this.addField()?.nativeElement;
    if (open && this.adding()) {
      if (this.adding()!.classId === classId && this.adding()!.part === part) {
        open.focus({ preventScroll: true });
        return;
      }
      if (this.takeAdded(open) === undefined) {
        open.focus({ preventScroll: true });
        return;
      }
    }
    this.lineError.set(undefined);
    this.canvas().reveal(this.layout().elements.get(classId)!, false);
    this.adding.set({ classId, part });
  }

  /** Enter adds and goes on, on an empty field it ends; so does Escape. */
  protected onAddKey(event: KeyboardEvent): void {
    const field = event.target as HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.addAndGoOn(field);
      return;
    }
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // An input method uses these keys itself.
    if (event.isComposing) return;
    const adding = this.adding();
    if (!adding || (event.key === 'Enter' && event.shiftKey && adding.part === 'notes')) return;
    event.preventDefault();
    const flow = field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter' && field.value.trim()) {
      this.addAndGoOn(field);
      if (this.adding()) return;
    } else {
      this.endAdding();
    }
    flow?.focus({ preventScroll: true });
  }

  /** As {@link addAndGoOn}, but nothing but the model changes, for who only tries it. */
  protected previewAdd(text: string): void {
    const adding = this.adding();
    if (!adding) return;
    this.store.apply((model) => {
      const added = addLine(model, adding.classId, adding.part, text);
      return 'error' in added ? model : added.diagram;
    });
  }

  /** Leaving the field adds what can be read; the rest is dropped. */
  protected leaveAdd(part: CardLine['part'], field: HTMLTextAreaElement): void {
    // Not for a field that is gone because adding goes on in another part.
    if (this.adding()?.part !== part) return;
    this.takeAdded(field);
    this.endAdding();
  }

  private endAdding(): void {
    this.adding.set(undefined);
    this.lineError.set(undefined);
  }

  private addAndGoOn(field: HTMLTextAreaElement): void {
    if (!field.value.trim()) return;
    const classId = this.adding()?.classId;
    const part = this.takeAdded(field);
    if (classId === undefined || part === undefined) return;
    field.value = '';
    field.rows = 1;
    // There is one stereotype only.
    if (part === 'stereotype') this.endAdding();
    else this.adding.set({ classId, part });
    this.canvas().revealWhenDrawn(this.layout().elements.get(classId)!);
  }

  /** Adds the typed line as one step; where it went, or nothing when it cannot be read. */
  private takeAdded(field: HTMLTextAreaElement): CardLine['part'] | undefined {
    const adding = this.adding();
    if (!adding) return undefined;
    let result: ReturnType<typeof addLine> | undefined;
    const before = this.store.model();
    this.store.apply((model) => {
      result = addLine(model, adding.classId, adding.part, field.value);
      return 'error' in result ? model : result.diagram;
    });
    // Locked: nothing was tried.
    if (!result) return undefined;
    if ('error' in result) {
      this.lineError.set(result.error);
      return undefined;
    }
    this.lineError.set(undefined);
    if (this.store.model() !== before) {
      const what = [LINE_NAMES[result.part], result.name].filter(Boolean).join(' ');
      this.announce(`${what} added to ${this.nameOf(adding.classId)}`);
    }
    return result.part;
  }

  /** N, A, M and Alt with an arrow. */
  private onDiagramKey(shortcut: Shortcut, event: KeyboardEvent): void {
    const [id, ...more] = this.selection.ids();
    const selected = this.store.model().classes.find((c) => c.id === id);
    if (!selected || more.length > 0) return;
    if (shortcut === ADD_ATTRIBUTE) this.startAdd(selected.id, 'attributes');
    else if (shortcut === ADD_METHOD) this.startAdd(selected.id, 'methods');
    else if (shortcut === ADD_BESIDE) this.addBeside(selected);
    else this.nudge(selected.id, event.key);
  }

  /**
   * Tab from the diagram goes to the bar of the selected class first: the packages, which come
   * before it, would take the selection and with it the bar.
   */
  private tabToBar(event: KeyboardEvent): void {
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (!target.matches('f-flow') || !this.inDiagram(target) || this.canvas().connecting()) return;
    const first = target.querySelector<HTMLButtonElement>('cx-member-bar button');
    if (!first) return;
    event.preventDefault();
    first.focus({ preventScroll: true });
  }

  /** From the end of the bar on to the packages, as Tab from the diagram went before. */
  protected leaveBar(event: KeyboardEvent): void {
    const flow = (event.target as HTMLElement).closest<HTMLElement>('f-flow');
    if (event.shiftKey) {
      event.preventDefault();
      flow?.focus({ preventScroll: true });
      return;
    }
    const group = flow?.querySelector<HTMLElement>('.f-group');
    if (!group) return;
    event.preventDefault();
    group.focus({ preventScroll: true });
  }

  private inDiagram(target: Node): boolean {
    return target === this.document.body || this.element.nativeElement.contains(target);
  }

  private addBeside(beside: Class): void {
    let id: string | undefined;
    this.store.apply((model) => {
      const result = addClassBeside(model, beside.id);
      id = result.id;
      return result.diagram;
    });
    if (id === undefined) return;
    this.added = this.store.model();
    this.selection.set([id]);
    this.canvas().revealWhenDrawn(this.layout().elements.get(id)!);
    // Only then the field: the flow sorts a new card among the others, which takes its focus.
    this.canvas().afterSorted(() => this.renaming.set(id));
    const name = this.nameOf(id);
    this.announce(`${name} added beside ${beside.name}. Type its name, then press Enter.`);
  }

  private nudge(id: string, key: string): void {
    const direction = key.slice('Arrow'.length).toLowerCase();
    const step = this.grid.gap();
    const by = {
      x: direction === 'left' ? -step : direction === 'right' ? step : 0,
      y: direction === 'up' ? -step : direction === 'down' ? step : 0,
    };
    const before = this.store.model().classes.find((c) => c.id === id)!.package;
    this.store.apply((model) => nudgeClass(model, id, by));
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    const { classes, packages } = this.store.model();
    const after = classes.find((c) => c.id === id)!.package;
    const within = packages.find((p) => p.id === after)?.name;
    const moved = `${this.nameOf(id)} moved ${direction}`;
    if (after === before) this.announce(moved);
    else this.announce(`${moved}, ${within ? `into package ${within}` : 'out of its package'}`);
  }

  private nameOf(id: string): string {
    const { classes, packages } = this.store.model();
    return [...classes, ...packages].find((element) => element.id === id)?.name ?? '';
  }

  private announce(message: string): void {
    this.spoken.announce(message);
  }

  /** Enter and leaving the field keep the name, Escape does not. */
  protected onRenameKey(event: KeyboardEvent, id: string): void {
    const field = event.target as HTMLInputElement;
    // Save and Open go on to the editor, with the name as typed.
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.rename(id, field.value);
      return;
    }
    // Arrows, space and delete are for the text, not for the canvas.
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    // A package takes the focus itself; a class cannot, the flow had it before.
    const back = field.closest<HTMLElement>('.f-group') ?? field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') this.rename(id, field.value);
    else {
      this.renaming.set(undefined);
      this.added = undefined;
      this.announce(`Name kept: ${this.nameOf(id)}`);
    }
    // The focus goes back to what was renamed.
    back?.focus({ preventScroll: true });
  }

  /** As {@link rename}, but the field stays. */
  protected previewRename(id: string, name: string): void {
    this.store.apply((model) => renameElement(model, id, name));
  }

  protected rename(id: string, name: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    const change = (model: ClassDiagram) => renameElement(model, id, name);
    // Only while nothing else has happened since the class was added.
    if (this.added === this.store.model()) this.store.amend(change);
    else this.store.apply(change);
    this.added = undefined;
    this.announce(`Named ${this.nameOf(id)}`);
  }

  /** As for the name; Shift+Enter breaks the line of a note. */
  protected onLineKey(event: KeyboardEvent): void {
    const field = event.target as HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && ['s', 'o'].includes(event.key.toLowerCase())) {
      this.confirmLine(field.value);
      return;
    }
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // An input method uses these keys itself.
    if (event.isComposing) return;
    const line = this.editing();
    if (!line || (event.key === 'Enter' && event.shiftKey && line.part === 'notes')) return;
    event.preventDefault();
    const flow = field.closest<HTMLElement>('f-flow');
    if (event.key === 'Enter') {
      if (!this.confirmLine(field.value)) return;
    } else {
      this.editing.set(undefined);
      this.announce(`${LINE_NAMES[line.part]} kept`);
    }
    flow?.focus({ preventScroll: true });
  }

  protected onLineInput(field: HTMLTextAreaElement): void {
    field.rows = field.value.split('\n').length;
    this.lineError.set(undefined);
  }

  /** As {@link confirmLine}, but the field stays; a line that cannot be read changes nothing. */
  protected previewLine(text: string): void {
    const line = this.editing();
    if (line) this.applyLine(line, text);
  }

  /** Leaving the field keeps what can be read, else the old line. */
  protected leaveLine(text: string): void {
    const line = this.editing();
    if (!line || this.confirmLine(text)) return;
    this.editing.set(undefined);
    this.announce(`${LINE_NAMES[line.part]} kept`);
  }

  /** Whether the line was taken; else the field stays and shows why. */
  private confirmLine(text: string): boolean {
    const line = this.editing();
    if (!line) return true;
    const before = this.store.model();
    const error = this.applyLine(line, text);
    this.lineError.set(error);
    if (error !== undefined) return false;
    this.editing.set(undefined);
    if (this.store.model() !== before) {
      this.announce(`${LINE_NAMES[line.part]} ${text.trim() ? 'changed' : 'removed'}`);
    }
    return true;
  }

  /** Why the text cannot be read; nothing when it was applied. */
  private applyLine(line: CardLine, text: string): string | undefined {
    let error: string | undefined;
    this.store.apply((model) => {
      const change = changeLine(model, line, text);
      if (!('error' in change)) return change.diagram;
      error = change.error;
      return model;
    });
    return error;
  }

  protected onDraggedOver(drag: CanvasDrag | undefined): void {
    const locked = this.store.locked();
    this.target.set(drag && !locked ? markedPackage(this.store.model(), drag) : undefined);
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    let message: string | undefined;
    this.store.apply((model) => {
      message = packageDropText(model, moves);
      return moveElements(model, moves);
    });
    if (message && !this.store.locked()) this.announce(message);
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected onConnect(link: CanvasLink): void {
    const { classes } = this.store.model();
    const from = classes.find((c) => c.id === link.sourceId)?.name;
    const to = classes.find((c) => c.id === link.targetId)?.name;
    if (from !== undefined && to !== undefined) this.drawn.set({ ...link, from, to });
  }

  protected onKind(kind: RelationKind): void {
    const link = this.drawn();
    this.drawn.set(undefined);
    if (!link) return;
    let added: string | undefined;
    this.store.apply((model) => {
      const result = relate(model, link, kind);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    const relation = `${RELATION_KIND_TEXTS[kind].name} from ${link.from} to ${link.to}`;
    this.announce(`${relation} added`);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
    this.announce('No relation added');
  }

  protected onRelinked(change: CanvasRelink): void {
    this.store.apply((model) => moveRelation(model, change));
  }

  protected addClass(): void {
    let added: string | undefined;
    this.store.apply((model) => {
      const result = addNewClass(model);
      added = result.id;
      return result.diagram;
    });
    if (added === undefined) return;
    this.selection.set([added]);
    this.canvas().fitWhenDrawn();
  }
}
