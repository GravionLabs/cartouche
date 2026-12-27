import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import type {
  DeploymentDiagram,
  DeploymentElement,
  DeploymentRelation,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { announcer } from '../diagram-keys';
import { chosenParent, parentChoiceOf, parentOptionsOf } from '../nested-changes';
import { NestingSection } from '../nesting-section';
import { DEPLOYMENT_NESTING, removeElements, renameElement } from './deployment-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './deployment-texts';

// Material Icons (Apache 2.0): "schema", "crop_square", "trending_flat" and "select_all".
const ICONS = {
  diagram: 'M14 9v2h-3V9H8.5V7H11V1H4v6h2.5v2H4v6h2.5v2H4v6h7v-6H8.5v-2H11v-2h3v2h7V9z',
  element:
    'M18 4H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H6V6h12v12z',
  relation: 'M22 12l-4-4v3H3v2h15v3z',
  several:
    'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
} as const;

/** A text as a field of one line holds it. */
const oneLine = (text: string): string => text.replace(/[\r\n]/g, '');

type Shown =
  | { readonly type: 'diagram'; readonly name: string }
  | { readonly type: 'element'; readonly element: DeploymentElement }
  | { readonly type: 'relation'; readonly relation: DeploymentRelation }
  | { readonly type: 'several'; readonly count: number };

/**
 * The name of the selected element and the node it lies in, which it changes, and else what is
 * selected: a relation by its ends, several by their number, which can be put into a node, and the
 * name of the diagram. Each selection can be deleted.
 */
@Component({
  selector: 'cx-deployment-inspector',
  imports: [InspectorFrame, InspectorSection, NestingSection],
  template: `
    @for (id of key(); track id) {
      @let now = shown();
      @switch (now.type) {
        @case ('element') {
          @let e = now.element;
          <cx-inspector-frame
            [icon]="icons.element"
            [kind]="types[e.type]"
            [name]="elementName(e)"
            closable
            [deleteLabel]="'Delete ' + types[e.type].toLowerCase()"
            (closed)="close()"
            (deleted)="remove()"
          >
            <cx-inspector-section title="Details">
              <label class="field">
                <span>Name</span>
                <input #name name="name" [value]="e.name" (change)="setName(e.id, name)" />
              </label>
              <label class="field">
                <span>Parent</span>
                <select #parent name="parent" (change)="move(parent.value)">
                  <option value="" [selected]="e.parent === undefined">None</option>
                  @for (option of parents(); track option.id) {
                    <option
                      [value]="option.id"
                      [selected]="e.parent === option.id"
                      [disabled]="option.refused"
                    >
                      {{ option.label }}
                    </option>
                  }
                </select>
              </label>
            </cx-inspector-section>
          </cx-inspector-frame>
        }
        @case ('relation') {
          @let r = now.relation;
          <cx-inspector-frame
            [icon]="icons.relation"
            [kind]="relationTexts[r.kind]"
            [name]="nameOf(r.from) + ' → ' + nameOf(r.to)"
            closable
            deleteLabel="Delete relation"
            (closed)="close()"
            (deleted)="remove()"
          />
        }
        @case ('several') {
          <cx-inspector-frame
            [icon]="icons.several"
            kind="Selection"
            [name]="now.count + ' elements'"
            closable
            deleteLabel="Delete selection"
            (closed)="close()"
            (deleted)="remove()"
          >
            <cx-nesting-section
              [choice]="choice()"
              none="No parent"
              mixed="Different parents"
              (chosen)="move($event)"
            />
          </cx-inspector-frame>
        }
        @case ('diagram') {
          <cx-inspector-frame [icon]="icons.diagram" kind="Diagram" [name]="now.name" />
        }
      }
    }
    <p class="announcement" role="status">{{ announcement() }}</p>
  `,
  styles: `
    /* Read by screen readers, not seen. */
    cx-deployment-inspector .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  // The styles of the fields reach the frame.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeploymentInspector {
  private readonly store = inject<DocumentStore<DeploymentDiagram>>(DocumentStore);
  private readonly selection = inject(Selection);

  protected readonly icons = ICONS;
  protected readonly types = TYPE_TEXTS;
  protected readonly relationTexts = RELATION_TEXTS;
  protected readonly elementName = elementName;

  protected readonly shown = computed<Shown>(() => {
    const { name, elements, relations } = this.store.model();
    const found = this.selection.ids().flatMap((id): Shown[] => {
      const element = elements.find((e) => e.id === id);
      if (element) return [{ type: 'element', element }];
      const relation = relations.find((r) => r.id === id);
      return relation ? [{ type: 'relation', relation }] : [];
    });
    if (found.length > 1) return { type: 'several', count: found.length };
    return found[0] ?? { type: 'diagram', name };
  });

  /** What is shown, as a list: another element gets fields of its own. */
  protected readonly key = computed(() => {
    const shown = this.shown();
    if (shown.type === 'element') return [shown.element.id];
    return [shown.type === 'relation' ? shown.relation.id : shown.type];
  });

  /** Where the selected elements can be put, as without a pointer on the canvas. */
  protected readonly choice = computed(() =>
    parentChoiceOf(DEPLOYMENT_NESTING, this.store.model(), this.selection.ids()),
  );

  /** The options for the one selected element. */
  protected readonly parents = computed(() => {
    const shown = this.shown();
    const parent = shown.type === 'element' ? shown.element.parent : undefined;
    return parentOptionsOf(DEPLOYMENT_NESTING, this.store.model(), this.choice(), parent);
  });

  private readonly spoken = announcer();
  protected readonly announcement = this.spoken.announcement;

  protected move(to: string): void {
    const ids = this.selection.ids();
    let message: string | undefined;
    this.store.apply((model) => {
      const result = chosenParent(DEPLOYMENT_NESTING, model, ids, to);
      message = result.message;
      return result.diagram;
    });
    if (message && !this.store.locked()) this.spoken.announce(message);
  }

  protected nameOf(id: string): string {
    const element = this.store.model().elements.find((e) => e.id === id);
    return element ? elementName(element) : id;
  }

  /** A name that was emptied comes back. */
  protected setName(id: string, field: HTMLInputElement): void {
    const name = () => this.store.model().elements.find((e) => e.id === id)?.name ?? '';
    // Saving with the keyboard commits also a field nobody typed in, which drops line breaks.
    if (field.value === oneLine(name())) return;
    this.store.apply((model) => renameElement(model, id, field.value));
    field.value = oneLine(name());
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
