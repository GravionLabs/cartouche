import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from '@angular/core';
import {
  changeDeploymentElement,
  changeDeploymentRelation,
  DEPLOYMENT_ELEMENT_TYPES,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentElementType,
  type DeploymentRelation,
  fitsDeploymentRelationEnd,
} from '@gravionlabs/cartouche-uml';
import { DocumentStore } from '../../documents/document-store';
import { Selection } from '../../documents/view-state';
import { ColorSwatches } from '../../inspector/color-swatches';
import { InspectorFrame } from '../../inspector/inspector-frame';
import { InspectorSection } from '../../inspector/inspector-section';
import { NestedInspector, type Option } from '../nested-inspector';
import { NestingSection } from '../nesting-section';
import { DEPLOYMENT_NESTING, removeElements, renameElement } from './deployment-changes';
import { elementName, RELATION_TEXTS, TYPE_TEXTS } from './deployment-texts';

/** Tells the lists of stereotypes of several inspectors apart. */
let inspectors = 0;

/**
 * The fields of the selected element or relation, and else the name of the diagram, which is edited
 * with its description in the card over the canvas; several elements can be put into a node. Each
 * selection can be deleted.
 */
@Component({
  selector: 'cx-deployment-inspector',
  imports: [ColorSwatches, InspectorFrame, InspectorSection, NestingSection],
  templateUrl: './deployment-inspector.html',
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
  protected readonly nested = new NestedInspector<
    DeploymentDiagram,
    DeploymentElement,
    DeploymentRelation
  >({
    store: this.store,
    selection: inject(Selection),
    kind: DEPLOYMENT_NESTING,
    relations: ({ relations }) => relations,
    relationKinds: DEPLOYMENT_RELATION_KINDS,
    relationTexts: RELATION_TEXTS,
    fitsEnd: (kind, _end, { type }) => fitsDeploymentRelationEnd(kind, type),
    changeElement: changeDeploymentElement,
    changeRelation: changeDeploymentRelation,
    rename: renameElement,
    remove: removeElements,
  });

  protected readonly types = TYPE_TEXTS;
  protected readonly elementName = elementName;
  protected readonly stereotypeList = `cx-deployment-stereotypes-${++inspectors}`;

  /** The types for the selected element; one it cannot become is not to be chosen. */
  protected readonly typeOptions = computed<readonly Option<DeploymentElementType>[]>(() => {
    const shown = this.nested.shown();
    if (shown.type !== 'element') return [];
    const { id, type } = shown.element;
    const model = this.store.model();
    return DEPLOYMENT_ELEMENT_TYPES.map((to) => ({
      id: to,
      text: TYPE_TEXTS[to],
      refused: to !== type && changeDeploymentElement(model, id, { type: to }) === model,
    }));
  });

  /** What the new type cannot have is removed with the change, which a screen reader is told. */
  protected setType(element: DeploymentElement, value: string): void {
    const type = value as DeploymentElementType;
    const before = this.store.model();
    this.store.apply((model) => changeDeploymentElement(model, element.id, { type }));
    const after = this.store.model();
    if (after === before) return;
    const relations = before.relations.length - after.relations.length;
    const removed = [
      ...(element.stereotype && type !== 'node' ? ['its stereotype'] : []),
      ...(relations ? [relations === 1 ? '1 relation' : `${relations} relations`] : []),
    ];
    if (removed.length) {
      this.nested.announce(
        `${elementName(element)} changed to ${TYPE_TEXTS[type].toLowerCase()}, removed ${removed.join(' and ')}`,
      );
    }
  }
}
