import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { ActivityDiagram } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { removeElements } from './activity-changes';
import { nodeName, TYPE_TEXTS } from './activity-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  node: 'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  flow: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

interface Shown {
  readonly id?: string;
  readonly icon: string;
  readonly kind: string;
  readonly name: string;
  /** What the button that removes the selection says; none for the diagram itself. */
  readonly remove?: string;
}

/** The name of the selected node or flow, and else that of the diagram. */
@Component({
  selector: 'cx-activity-inspector',
  imports: [InspectorFrame],
  template: `
    @let now = shown();
    @if (now.remove) {
      <cx-inspector-frame
        [icon]="now.icon"
        [kind]="now.kind"
        [name]="now.name"
        closable
        [deleteLabel]="now.remove"
        (closed)="close()"
        (deleted)="remove()"
      />
    } @else {
      <cx-inspector-frame [icon]="now.icon" [kind]="now.kind" [name]="now.name" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityInspector {
  private readonly store = inject<DocumentStore<ActivityDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly shown = computed<Shown>(() => {
    const { name, nodes, flows } = this.store.model();
    const nameOf = (id: string) => {
      const node = nodes.find((n) => n.id === id);
      return node ? nodeName(node) : id;
    };
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const node = nodes.find((n) => n.id === id);
      if (node) {
        const kind = TYPE_TEXTS[node.type];
        return [
          {
            icon: ICONS.node,
            kind,
            name: nodeName(node),
            remove: `Delete ${kind.toLowerCase()}`,
          },
        ];
      }
      const flow = flows.find((f) => f.id === id);
      return flow
        ? [
            {
              icon: ICONS.flow,
              kind: 'Flow',
              name: `${nameOf(flow.from)} → ${nameOf(flow.to)}`,
              remove: 'Delete flow',
            },
          ]
        : [];
    });
    if (found.length > 1) {
      return {
        icon: ICONS.several,
        kind: 'Selection',
        name: `${found.length} elements`,
        remove: 'Delete selection',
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
