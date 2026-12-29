import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  changeComponentElement,
  changeComponentRelation,
  COMPONENT_RELATION_KINDS,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentRelation,
  fitsRelationEnd,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { SeveralColorSection } from '../../inspector/several-color-section';
import { NestedInspector } from '../nested-inspector';
import { NestingSection } from '../nesting-section';
import { COMPONENT_NESTING, removeElements, renameElement } from './component-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './component-texts';

/** The relations listed for a component, from it, and for an interface, to it. */
const LISTS = {
  component: [
    { kind: 'provides', title: 'Provides', near: 'from', far: 'to' },
    { kind: 'requires', title: 'Requires', near: 'from', far: 'to' },
  ],
  interface: [
    { kind: 'provides', title: 'Provided by', near: 'to', far: 'from' },
    { kind: 'requires', title: 'Required by', near: 'to', far: 'from' },
  ],
  package: [],
} as const;

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, and else the name of the diagram; several
 * elements can be colored and put into a package or component.
 */
@Component({
  selector: 'cx-component-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection, SeveralColorSection],
  templateUrl: './component-inspector.html',
  styles: `
    cx-component-inspector .entries {
      display: grid;
      gap: var(--h-space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    cx-component-inspector .entries button {
      width: 100%;
      text-align: left;
      overflow-wrap: anywhere;
    }
    /* Read by screen readers, not seen. */
    cx-component-inspector .announcement {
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
export class ComponentInspector {
  private readonly store = inject<DocumentStore<ComponentDiagram>>(DocumentStore);
  protected readonly nested = new NestedInspector<
    ComponentDiagram,
    ComponentElement,
    ComponentRelation
  >({
    store: this.store,
    selection: inject(Selection),
    kind: COMPONENT_NESTING,
    relations: ({ relations }) => relations,
    relationKinds: COMPONENT_RELATION_KINDS,
    relationTexts: RELATION_TEXTS,
    fitsEnd: (kind, end, { type }) => fitsRelationEnd(kind, end, type),
    changeElement: changeComponentElement,
    changeRelation: changeComponentRelation,
    rename: renameElement,
    remove: removeElements,
  });

  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly stereotypeList = `cx-component-stereotypes-${++inspectors}`;

  /** What the selected component or interface provides and requires, or who does it. */
  protected readonly lists = computed(() => {
    const shown = this.nested.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const { relations } = this.store.model();
    return LISTS[type].map(({ kind, title, near, far }) => ({
      title,
      entries: relations
        .filter((r) => r.kind === kind && r[near] === id)
        .map((r) => this.nested.entryOf(r, far)),
    }));
  });
}
