import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { ComponentDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { removeElements } from './component-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './component-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  element:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

interface Shown {
  readonly icon: string;
  readonly kind: string;
  readonly name: string;
  /** What deletes the selection is called; none for the diagram. */
  readonly delete?: string;
}

/** What is selected and its name, or else the name of the diagram; it can be deleted here. */
@Component({
  selector: 'cx-component-inspector',
  imports: [InspectorFrame],
  template: `
    @let now = shown();
    <cx-inspector-frame
      [icon]="now.icon"
      [kind]="now.kind"
      [name]="now.name"
      [closable]="!!now.delete"
      [deleteLabel]="now.delete"
      (closed)="close()"
      (deleted)="remove()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComponentInspector {
  private readonly store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly shown = computed<Shown>(() => {
    const { name, elements, relations } = this.store.model();
    const nameOf = (id: string) => {
      const element = elements.find((e) => e.id === id);
      return element ? elementName(element) : id;
    };
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const element = elements.find((e) => e.id === id);
      if (element) {
        const kind = TYPE_TEXTS[element.type];
        return [
          {
            icon: ICONS.element,
            kind,
            name: elementName(element),
            delete: `Delete ${kind.toLowerCase()}`,
          },
        ];
      }
      const relation = relations.find((r) => r.id === id);
      return relation
        ? [
            {
              icon: ICONS.relation,
              kind: RELATION_TEXTS[relation.kind],
              name: `${nameOf(relation.from)} → ${nameOf(relation.to)}`,
              delete: 'Delete relation',
            },
          ]
        : [];
    });
    if (found.length > 1) {
      return {
        icon: ICONS.several,
        kind: 'Selection',
        name: `${found.length} elements`,
        delete: 'Delete selection',
      };
    }
    return found[0] ?? { icon: ICONS.diagram, kind: 'Diagram', name };
  });

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }
}
