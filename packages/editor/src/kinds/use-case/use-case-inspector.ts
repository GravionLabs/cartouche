import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type { UseCaseDiagram, UseCaseElement } from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf, parentOptionsOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { removeElements, USE_CASE_NESTING } from './use-case-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './use-case-texts';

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
  /** Without it there is nothing to delete or close. */
  readonly deleteLabel?: string;
  /** Only for one use case, which has the field Parent. */
  readonly useCase?: UseCaseElement;
}

/**
 * The name of the diagram or of the selection, which can be deleted; use cases can be put into a
 * system.
 */
@Component({
  selector: 'cx-use-case-inspector',
  imports: [InspectorFrame, InspectorSection, NestingSection],
  template: `
    @let now = shown();
    <cx-inspector-frame
      [icon]="now.icon"
      [kind]="now.kind"
      [name]="now.name"
      [closable]="!!now.deleteLabel"
      [deleteLabel]="now.deleteLabel"
      (closed)="close()"
      (deleted)="remove()"
    >
      @if (now.useCase; as useCase) {
        <!-- Another use case gets a field of its own. -->
        @for (id of [useCase.id]; track id) {
          <cx-inspector-section title="Details">
            <label class="field">
              <span>Parent</span>
              <select #parent name="parent" (change)="move(parent.value)">
                <option value="" [selected]="useCase.parent === undefined">None</option>
                @for (option of parents(); track option.id) {
                  <option
                    [value]="option.id"
                    [selected]="useCase.parent === option.id"
                    [disabled]="option.refused"
                  >
                    {{ option.label }}
                  </option>
                }
              </select>
            </label>
          </cx-inspector-section>
        }
      } @else {
        <cx-nesting-section
          [choice]="choice()"
          none="No system"
          mixed="Different systems"
          (chosen)="move($event)"
        />
      }
    </cx-inspector-frame>
    <p class="announcement" role="status">{{ announcement() }}</p>
  `,
  styles: `
    /* Read by screen readers, not seen. */
    cx-use-case-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UseCaseInspector {
  private readonly store = inject<DocumentStore<UseCaseDiagram>>(DocumentStore);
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
            deleteLabel: `Delete ${kind.toLowerCase()}`,
            ...(element.type === 'use-case' ? { useCase: element } : {}),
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
              deleteLabel: 'Delete relation',
            },
          ]
        : [];
    });
    if (found.length > 1) {
      return {
        icon: ICONS.several,
        kind: 'Selection',
        name: `${found.length} elements`,
        deleteLabel: 'Delete selection',
      };
    }
    return found[0] ?? { icon: ICONS.diagram, kind: 'Diagram', name };
  });

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(USE_CASE_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected use case. */
  protected readonly parents = computed(() =>
    parentOptionsOf(
      USE_CASE_NESTING,
      this.store.model(),
      this.choice(),
      this.shown().useCase?.parent,
    ),
  );

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(USE_CASE_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  protected remove(): void {
    const ids = this.selection.ids();
    this.store.apply((model) => removeElements(model, ids));
    this.selection.clear();
  }

  protected close(): void {
    this.selection.clear();
  }
}
