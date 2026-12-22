import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { ErDiagram } from '@gravionlabs/cartouche-er';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { removeElements } from './er-changes';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  entity:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relationship: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

interface Shown {
  /** Another one gets a panel of its own. */
  readonly key: string;
  readonly icon: string;
  readonly kind: string;
  readonly name: string;
  /** None for the diagram, which is shown while nothing is selected. */
  readonly deleteLabel?: string;
}

/** What is selected, by its kind and name, and else the diagram. Its fields come later. */
@Component({
  selector: 'cx-er-inspector',
  imports: [InspectorFrame],
  template: `
    @for (now of [shown()]; track now.key) {
      <cx-inspector-frame
        [icon]="now.icon"
        [kind]="now.kind"
        [name]="now.name"
        [closable]="!!now.deleteLabel"
        [deleteLabel]="now.deleteLabel"
        (closed)="close()"
        (deleted)="remove()"
      />
    }
  `,
  // No fields yet: the empty part of the frame and the line above it are not shown.
  styles: `
    cx-er-inspector .content {
      display: none;
    }
    cx-er-inspector .header:has(+ .content:last-child) {
      border-bottom: 0;
    }
  `,
  // The styles reach the frame; every rule starts with `cx-er-inspector`.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErInspector {
  private readonly store = inject<DocumentStore<ErDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly shown = computed<Shown>(() => {
    const { name, entities, relationships } = this.store.model();
    const nameOf = (id: string) => entities.find((e) => e.id === id)?.name ?? id;
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const entity = entities.find((e) => e.id === id);
      if (entity) {
        return [
          {
            key: id,
            icon: ICONS.entity,
            kind: 'Entity',
            name: entity.name,
            deleteLabel: 'Delete entity',
          },
        ];
      }
      const r = relationships.find((e) => e.id === id);
      if (!r) return [];
      return [
        {
          key: id,
          icon: ICONS.relationship,
          kind: 'Relationship',
          name: r.label || `${nameOf(r.from)} → ${nameOf(r.to)}`,
          deleteLabel: 'Delete relationship',
        },
      ];
    });
    if (found.length > 1) {
      return {
        key: 'several',
        icon: ICONS.several,
        kind: 'Selection',
        name: `${found.length} elements`,
        deleteLabel: 'Delete selection',
      };
    }
    return found[0] ?? { key: 'diagram', icon: ICONS.diagram, kind: 'Diagram', name };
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
