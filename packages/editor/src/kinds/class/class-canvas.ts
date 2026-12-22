import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import {
  CLASS_MARKERS,
  CLASS_RELATION_STYLES,
  type Class,
  type ClassDiagram,
  drawClassRelations,
  layoutClassDiagram,
  type RelationKind,
} from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type {
  CanvasConnection,
  CanvasGroup,
  CanvasLink,
  CanvasMove,
  CanvasNode,
  CanvasRelink,
} from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { CoversCanvas } from '../../canvas/covers-canvas';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { mayRun, shortcutById, shortcutOf } from '../../shortcuts/shortcuts';
import {
  addNewClass,
  moveElements,
  moveRelation,
  relate,
  removeElements,
  renameElement,
} from './class-changes';
import { RelationChoice } from './relation-choice';
import { RELATION_KIND_TEXTS } from './relation-kinds';
import { RelationLegend } from './relation-legend';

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

/** The canvas of a class diagram: packages with their classes as cards, and their relations. */
@Component({
  selector: 'cx-class-canvas',
  imports: [
    Canvas,
    CanvasGroupTemplate,
    CanvasNodeTemplate,
    CoversCanvas,
    HxButton,
    RelationChoice,
    RelationLegend,
  ],
  templateUrl: './class-canvas.html',
  styleUrl: './class-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-class-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'startRename($event)' },
})
export class ClassCanvas {
  private readonly store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required(Canvas);
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('nameField');

  /** The class or package whose name is being typed on the canvas. */
  protected readonly renaming = signal<string | undefined>(undefined);

  constructor() {
    effect(() => {
      const field = this.nameField()?.nativeElement;
      // The canvas has brought it into view; the browser would scroll the drawing area instead.
      field?.focus({ preventScroll: true });
      field?.select();
    });
  }

  private readonly layout = computed(() => layoutClassDiagram(this.store.model()));

  protected readonly groups = computed<readonly PackageGroup[]>(() => {
    const { elements } = this.layout();
    return this.store.model().packages.map((p) => {
      const { x, y, width, height } = elements.get(p.id)!;
      return {
        id: p.id,
        position: { x, y },
        size: { width, height },
        label: `Package ${p.name}`,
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

  /** The relations as the SVG draws them: the same lines, texts in the same places. */
  protected readonly connections = computed<readonly CanvasConnection[]>(() => {
    const diagram = this.store.model();
    const { relations, texts } = drawClassRelations(diagram, this.layout());
    const names = new Map(diagram.classes.map((c) => [c.id, c.name]));
    return relations.map(({ relation: { id, kind, from, to }, points }) => {
      const own = texts.filter((text) => text.relationId === id);
      const { start, end, dashed } = CLASS_RELATION_STYLES[kind];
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

  /** A line that was drawn and waits for its kind. */
  protected readonly drawn = signal<(CanvasLink & { from: string; to: string }) | undefined>(
    undefined,
  );

  protected readonly empty = computed(() => {
    const { classes, packages } = this.store.model();
    return classes.length === 0 && packages.length === 0;
  });

  protected startRename(event: KeyboardEvent): void {
    const shortcut = shortcutOf(event, [RENAME]);
    if (!shortcut || !mayRun(event, shortcut, this.document)) return;
    const [id, ...more] = this.selection.ids();
    const { classes, packages } = this.store.model();
    if (id === undefined || more.length > 0) return;
    if (![...classes, ...packages].some((e) => e.id === id)) return;
    event.preventDefault();
    this.canvas().reveal(this.layout().elements.get(id)!, false);
    this.renaming.set(id);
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
    else this.renaming.set(undefined);
    // The focus goes back to what was renamed.
    back?.focus({ preventScroll: true });
  }

  protected rename(id: string, name: string): void {
    if (this.renaming() !== id) return;
    this.renaming.set(undefined);
    this.store.apply((model) => renameElement(model, id, name));
  }

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => moveElements(model, moves));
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
    if (added !== undefined) this.selection.set([added]);
  }

  protected onCancel(): void {
    this.drawn.set(undefined);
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

/** The color of the accent bar, as the SVG draws it; the primary one without. */
function accentOf(color: NodeColor | undefined): string {
  if (!color) return 'var(--h-primary-color)';
  return color.startsWith('#') ? color : `var(--h-${color}-500)`;
}
