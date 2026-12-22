import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { NodeColor } from '@gravionlabs/cartouche-format';
import { type Class, type ClassDiagram, layoutClassDiagram } from '@gravionlabs/cartouche-uml';
import { HxButton } from '@gravionlabs/helix-ui';
import { Canvas } from '../../canvas/canvas';
import type { CanvasGroup, CanvasMove, CanvasNode } from '../../canvas/canvas-model';
import { CanvasGroupTemplate, CanvasNodeTemplate } from '../../canvas/canvas-node-template';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { addNewClass, moveElements, removeElements } from './class-changes';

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

/** The canvas of a class diagram: packages with their classes as cards. */
@Component({
  selector: 'cx-class-canvas',
  imports: [Canvas, CanvasGroupTemplate, CanvasNodeTemplate, HxButton],
  templateUrl: './class-canvas.html',
  styleUrl: './class-canvas.css',
  // The styles reach the elements f-flow draws; every rule starts with `cx-class-canvas`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassCanvas {
  private readonly store = inject<DocumentStore<ClassDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);
  private readonly canvas = viewChild.required(Canvas);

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

  protected readonly empty = computed(() => {
    const { classes, packages } = this.store.model();
    return classes.length === 0 && packages.length === 0;
  });

  protected onMoved(moves: readonly CanvasMove[]): void {
    this.store.apply((model) => moveElements(model, moves));
  }

  protected onDelete(ids: readonly string[]): void {
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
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
